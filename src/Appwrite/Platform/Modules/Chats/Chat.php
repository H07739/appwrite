<?php

namespace Appwrite\Platform\Modules\Chats;

use Appwrite\Extend\Exception;
use Utopia\Database\Attribute;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\Duplicate;
use Utopia\Database\Exception\NotFound;
use Utopia\Database\Id;
use Utopia\Database\Index;
use Utopia\Database\Query;

final class Chat
{
    public const EMOJI = ['❤️', '👍', '😂', '😮', '😢', '🙏', '🔥'];
    public const ROOM_ACTIONS = ['read', 'typing', 'pin', 'archive', 'mute', 'block', 'leave', 'star', 'unstar'];
    public const STAR_LIMIT = 20;
    public const TEXT_LIMIT = 4000;
    public const TITLE_LIMIT = 80;

    private const ROOMS = 'chatRooms';
    private const MEMBERSHIPS = 'chatMemberships';
    private const MESSAGES = 'chatMessages';
    private const PAGE_SIZE = 40;
    private const TYPING_SECONDS = 8;

    public function __construct(private Database $db, private string $project, private string $space, private array $me, private ?ChatEvents $events = null)
    {
    }

    public function rooms(string $cursor = ''): array
    {
        return $this->db->getAuthorization()->skip(function () use ($cursor): array {
            $queries = [
                Query::equal('project', [$this->project]),
                Query::equal('space', [$this->space]),
                Query::equal('userKey', [$this->me['key']]),
                Query::orderDesc('$updatedAt'),
                Query::limit(self::PAGE_SIZE + 1),
            ];
            if ($cursor !== '') {
                $membership = $this->get(self::MEMBERSHIPS, $this->membershipId($cursor, $this->me['key']));
                if ($membership->isEmpty()) {
                    throw new Exception(Exception::GENERAL_CURSOR_NOT_FOUND);
                }
                $queries[] = Query::cursorAfter($membership);
            }
            $memberships = $this->find(self::MEMBERSHIPS, $queries);
            $roomIds = array_map(static fn (Document $row): string => $row->getAttribute('room'), array_slice($memberships, 0, self::PAGE_SIZE));
            $rooms = $this->findById(self::ROOMS, $roomIds);
            $latest = $this->findById(self::MESSAGES, array_values(array_filter(
                array_map(static fn (Document $row): string => $row->getAttribute('lastMessage', ''), $rooms),
            )));

            $result = [];
            foreach ($roomIds as $id) {
                $room = $rooms[$id] ?? new Document();
                if ($this->canAccess($room, self::unpack($room, 'members'))) {
                    $result[] = $this->presentRoom($room, $latest[$room->getAttribute('lastMessage', '')] ?? null);
                }
            }

            return ['rooms' => $result, 'more' => count($memberships) > self::PAGE_SIZE];
        });
    }

    public function create(string $kind, string $title, array $others): array
    {
        $title = trim($title);
        $others = array_values($others);
        if (! in_array($kind, ['direct', 'group'], true) || count($others) < 1 || count($others) > 29
            || ($kind === 'direct' && count($others) !== 1)
            || ! self::validText($title, self::TITLE_LIMIT) || ($kind === 'group' && $title === '')) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Choose valid chat members and a group title of up to 80 characters.');
        }

        $members = [];
        $publicIds = [];
        foreach ([$this->me, ...$others] as $person) {
            $key = $person['key'] ?? '';
            $id = $person['id'] ?? '';
            $name = $person['name'] ?? '';
            if ($key === '' || $id === '' || isset($members[self::memberKey($key)]) || isset($publicIds[$id])) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Each chat participant must be a different user.');
            }
            $publicIds[$id] = true;
            $members[self::memberKey($key)] = [
                'id' => $id,
                'name' => $name,
                'readPosition' => 0,
                'unread' => 0,
            ];
        }

        $id = Id::unique();
        if ($kind === 'direct') {
            $participants = [$this->me['key'], $others[0]['key']];
            sort($participants, SORT_STRING);
            $id = $this->scopedId('direct', ...$participants);
        }

        return $this->db->getAuthorization()->skip(function () use ($id, $kind, $title, $members): array {
            $save = fn (): array => $this->db->withTransaction(function () use ($id, $kind, $title, $members): array {
                if ($kind === 'direct') {
                    $existing = $this->get(self::ROOMS, $id, true);
                    if ($this->canAccess($existing, self::unpack($existing, 'members'))) {
                        return [$existing, false];
                    }
                }

                $room = $this->db->createDocument(self::ROOMS, new Document([
                    '$id' => $id,
                    'project' => $this->project,
                    'space' => $this->space,
                    'kind' => $kind,
                    'title' => $kind === 'group' ? $title : '',
                    'members' => self::pack($members),
                    'lastPosition' => 0,
                ]));
                $memberships = [];
                foreach (array_keys($members) as $memberKey) {
                    $key = substr($memberKey, 1);
                    $memberships[] = new Document([
                        '$id' => $this->membershipId($id, $key),
                        'project' => $this->project,
                        'space' => $this->space,
                        'room' => $id,
                        'userKey' => $key,
                    ]);
                }
                $this->db->createDocuments(self::MEMBERSHIPS, $memberships);

                return [$room, true];
            });
            try {
                try {
                    [$room, $created] = $save();
                } catch (NotFound) {
                    $this->prepare();
                    [$room, $created] = $save();
                }
            } catch (Duplicate $error) {
                if ($kind !== 'direct') {
                    throw $error;
                }
                $room = $this->requireRoom($id);
                $created = false;
            }

            if ($created) {
                $this->notify('room.created', $id, $members, ['kind' => $kind]);
            }

            return $this->presentRoom($room);
        });
    }

    public function messages(string $roomId, string $cursor = '', string $view = 'all', string $after = ''): array
    {
        return $this->db->getAuthorization()->skip(function () use ($roomId, $cursor, $view, $after): array {
            if (($cursor !== '' && $after !== '') || ($view === 'starred' && ($after !== '' || $cursor !== ''))) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Use only one of cursor, after or the starred view.');
            }
            $room = $this->requireRoom($roomId);
            $members = self::unpack($room, 'members');
            if ($view === 'starred') {
                // Resolve the original records, including edits to messages on older pages.
                $ids = $members[self::memberKey($this->me['key'])]['stars'] ?? [];
                $rows = $this->findById(self::MESSAGES, $ids);
                $items = [];
                foreach ($ids as $id) {
                    $row = $rows[$id] ?? null;
                    if ($row && $row->getAttribute('room') === $roomId && ! $row->getAttribute('deleted')) {
                        $items[] = self::presentMessage($row, $members);
                    }
                }

                return ['room' => $this->presentRoom($room), 'messages' => $items, 'more' => false];
            }
            $queries = [
                Query::equal('project', [$this->project]),
                Query::equal('room', [$roomId]),
                $after === '' ? Query::orderDesc('position') : Query::orderAsc('position'),
                Query::limit(self::PAGE_SIZE + 1),
            ];
            if ($cursor !== '' || $after !== '') {
                $anchor = $this->message($roomId, $after !== '' ? $after : $cursor);
                if ($anchor->isEmpty()) {
                    throw new Exception(Exception::GENERAL_CURSOR_NOT_FOUND);
                }
                $queries[] = $after === ''
                    ? Query::lessThan('position', $anchor->getAttribute('position'))
                    : Query::greaterThan('position', $anchor->getAttribute('position'));
            }
            $rows = $this->find(self::MESSAGES, $queries);
            $items = array_slice($rows, 0, self::PAGE_SIZE);
            if ($after === '') {
                $items = array_reverse($items);
            }

            return [
                'room' => $this->presentRoom($room),
                'messages' => array_map(fn (Document $row): array => self::presentMessage($row, $members), $items),
                'more' => count($rows) > self::PAGE_SIZE,
            ];
        });
    }

    public function send(string $roomId, string $text, string $replyTo, string $clientId): array
    {
        $text = self::messageText($text);
        if (! self::validText($clientId, 64) || strlen($clientId) > 64) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a valid client message ID of up to 64 bytes.');
        }
        $actor = self::memberKey($this->me['key']);
        $id = $clientId === '' ? Id::unique() : $this->scopedId('message', $roomId, $this->me['key'], $clientId);

        [$result, $audience] = $this->write(function () use ($roomId, $text, $replyTo, $clientId, $id, $actor): array {
            $room = $this->requireRoom($roomId, true);
            $members = self::unpack($room, 'members');
            if ($clientId !== '') {
                $existing = $this->message($roomId, $id);
                if (! $existing->isEmpty()) {
                    return [self::presentMessage($existing, $members), []];
                }
            }
            self::allowInteraction($members);
            if ($replyTo !== '' && $this->message($roomId, $replyTo)->isEmpty()) {
                throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'Reply message not found.');
            }

            $position = (int) $room->getAttribute('lastPosition') + 1;
            $saved = $this->db->createDocument(self::MESSAGES, new Document([
                '$id' => $id,
                'project' => $this->project,
                'room' => $roomId,
                'senderKey' => $this->me['key'],
                'position' => $position,
                'body' => $text,
                'replyTo' => $replyTo,
                'reactions' => self::pack([]),
                'deleted' => false,
                'edited' => false,
                'revision' => 1,
            ]));
            $membershipIds = [];
            foreach ($members as $key => &$member) {
                if (! ($member['left'] ?? false)) {
                    $membershipIds[] = $this->membershipId($roomId, substr($key, 1));
                }
                if ($key !== $actor && ! ($member['left'] ?? false)) {
                    $member['unread']++;
                }
            }
            unset($member);
            // Move active conversations into every participant's first inbox page.
            // Reads, typing, stars and preferences never change this ordering.
            $this->db->updateDocuments(self::MEMBERSHIPS, new Document(['$updatedAt' => $saved->getCreatedAt()]), [
                Query::equal('$id', $membershipIds),
                Query::equal('project', [$this->project]),
                Query::equal('room', [$roomId]),
            ]);
            unset($members[$actor]['typingUntil']);
            $this->db->updateDocument(self::ROOMS, $roomId, new Document([
                'members' => self::pack($members),
                'lastPosition' => $position,
                'lastMessage' => $id,
            ]));

            return [self::presentMessage($saved, $members), $members];
        });

        $this->notify('message.created', $roomId, $audience, ['message' => $result]);

        return $result;
    }

    public function change(string $roomId, string $messageId, string $action, string $value, int $revision): array
    {
        if (! in_array($action, ['edit', 'delete', 'react'], true)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Choose a valid message action.');
        }
        if ($action === 'react' && $value !== '' && ! in_array($value, self::EMOJI, true)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Choose a supported reaction.');
        }

        [$result, $audience] = $this->write(function () use ($roomId, $messageId, $action, $value, $revision): array {
            $room = $this->requireRoom($roomId, true);
            $members = self::unpack($room, 'members');
            $message = $this->message($roomId, $messageId);
            if ($message->isEmpty() || ($action !== 'react' && $message->getAttribute('senderKey') !== $this->me['key'])) {
                throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'Message not found.');
            }
            if ($action !== 'delete') {
                self::allowInteraction($members);
            }
            $currentRevision = (int) $message->getAttribute('revision');
            if ($action !== 'react' && $currentRevision !== $revision) {
                throw new Exception(Exception::DOCUMENT_UPDATE_CONFLICT, 'The message changed. Refresh and try again.');
            }
            if ($message->getAttribute('deleted')) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Retracted messages cannot be changed.');
            }

            $changes = match ($action) {
                'edit' => ['body' => self::messageText($value), 'edited' => true, 'revision' => $currentRevision + 1],
                'delete' => ['body' => '', 'reactions' => self::pack([]), 'deleted' => true, 'revision' => $currentRevision + 1],
                'react' => $this->reaction($message, $value),
            };
            $saved = $this->db->updateDocument(self::MESSAGES, $messageId, new Document($changes));

            if ($action === 'delete') {
                foreach (array_keys($members) as $key) {
                    if (! empty($members[$key]['stars'])) {
                        $members[$key]['stars'] = array_values(array_diff($members[$key]['stars'], [$messageId]));
                    }
                }
                $this->db->updateDocument(self::ROOMS, $roomId, new Document(['members' => self::pack($members)]));
            }

            return [self::presentMessage($saved, $members), $members];
        });

        $event = match ($action) {
            'edit' => 'message.updated',
            'delete' => 'message.deleted',
            'react' => 'message.reaction',
        };
        $this->notify($event, $roomId, $audience, ['message' => $result]);

        return $result;
    }

    public function update(string $roomId, string $action, string $value): array
    {
        if (! in_array($action, self::ROOM_ACTIONS, true)
            || (! in_array($action, ['read', 'star', 'unstar'], true) && ! in_array($value, ['0', '1'], true))) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Choose a valid chat action and value.');
        }

        [$result, $audience] = $this->write(function () use ($roomId, $action, $value): array {
            $room = $this->requireRoom($roomId, true);
            $members = self::unpack($room, 'members');
            $me = self::memberKey($this->me['key']);
            if ($action === 'read') {
                $seen = $this->message($roomId, $value);
                if ($seen->isEmpty()) {
                    throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'Message not found.');
                }
                $position = (int) $seen->getAttribute('position');
                if ($position <= $members[$me]['readPosition']) {
                    return [$this->presentRoom($room), []];
                }

                $members[$me]['readPosition'] = $position;
                $members[$me]['unread'] = $position === (int) $room->getAttribute('lastPosition') ? 0 : $this->db->count(self::MESSAGES, [
                    Query::equal('project', [$this->project]),
                    Query::equal('room', [$roomId]),
                    Query::greaterThan('position', $position),
                    Query::notEqual('senderKey', [$this->me['key']]),
                ]);
            } elseif ($action === 'star' || $action === 'unstar') {
                $message = $this->message($roomId, $value);
                if ($message->isEmpty() || $message->getAttribute('deleted')) {
                    throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'Message not found.');
                }
                $stars = array_values(array_diff($members[$me]['stars'] ?? [], [$value]));
                if ($action === 'star') {
                    if (count($stars) >= self::STAR_LIMIT) {
                        throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Remove a star before adding another one.');
                    }
                    array_unshift($stars, $value);
                }
                $members[$me]['stars'] = $stars;
            } elseif ($action === 'leave') {
                if ($room->getAttribute('kind') !== 'group' || $value !== '1') {
                    throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Only group conversations can be left.');
                }
                // Keep historical authors available to remaining members. Revocation
                // and removal from this user's list commit under the same room lock.
                $members[$me]['left'] = true;
                unset($members[$me]['stars']);
                $members[$me]['typingUntil'] = 0;
                $this->db->deleteDocument(self::MEMBERSHIPS, $this->membershipId($roomId, $this->me['key']));
            } elseif ($action === 'block') {
                if ($room->getAttribute('kind') !== 'direct') {
                    throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Blocking is only available in direct messages.');
                }
                $members[$me]['block'] = $value === '1';
                if ($value === '1') {
                    foreach (array_keys($members) as $key) {
                        $members[$key]['typingUntil'] = 0;
                    }
                }
            } elseif ($action === 'typing') {
                if ($value === '1') {
                    self::allowInteraction($members);
                }
                $members[$me]['typingUntil'] = $value === '1' ? time() + self::TYPING_SECONDS : 0;
            } else {
                $members[$me][$action] = $value === '1';
            }

            $saved = $this->db->updateDocument(self::ROOMS, $roomId, new Document(['members' => self::pack($members)]));

            return [$this->presentRoom($saved), $members];
        });

        // Never send a viewer's private room state (including stars or unread counts).
        if ($action === 'leave') {
            $this->notify('member.left', $roomId, $audience);
        } elseif ($result['canSend'] && $action === 'typing') {
            $this->notify('user.typing', $roomId, $audience, [
                'typing' => $value === '1',
                'expiresIn' => $value === '1' ? self::TYPING_SECONDS : 0,
            ]);
        } elseif ($result['canSend'] && $action === 'read') {
            $this->notify('message.read', $roomId, $audience, ['messageId' => $value]);
        }

        return $result;
    }

    // Publish only after commit. A broker outage must not turn a saved message
    // into an HTTP failure. Clients can catch up from the last message ID.
    private function notify(string $event, string $roomId, array $members, array $data = []): void
    {
        if (!$this->events || !$members || $this->space !== 'app') {
            return;
        }

        try {
            $this->events->publish($event, [
                'roomId' => $roomId,
                'actorId' => $this->me['id'],
                ...$data,
            ], $members);
        } catch (\Throwable $error) {
            \Utopia\Console\Console::error('Chat realtime publish failed for '.$event.' ('.$error::class.')');
        }
    }

    public static function deleteProject(Database $db, string $project): void
    {
        $db->getAuthorization()->skip(function () use ($db, $project): void {
            foreach ([self::MESSAGES, self::MEMBERSHIPS, self::ROOMS] as $collection) {
                try {
                    $db->deleteDocuments($collection, [Query::equal('project', [$project])]);
                } catch (NotFound) {
                    // The collection was never initialized.
                }
            }
        });
    }

    private function requireRoom(string $id, bool $forUpdate = false): Document
    {
        if ($forUpdate && $this->get(self::MEMBERSHIPS, $this->membershipId($id, $this->me['key']))->isEmpty()) {
            throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'Chat room not found.');
        }
        $room = $this->get(self::ROOMS, $id, $forUpdate);
        if (! $this->canAccess($room, self::unpack($room, 'members'))) {
            throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'Chat room not found.');
        }

        return $room;
    }

    private function canAccess(Document $room, array $members): bool
    {
        return $room->getAttribute('project') === $this->project
            && $room->getAttribute('space') === $this->space
            && ($members[self::memberKey($this->me['key'])]['id'] ?? null) === $this->me['id']
            && ! ($members[self::memberKey($this->me['key'])]['left'] ?? false);
    }

    private static function allowInteraction(array $members): void
    {
        if (in_array(true, array_column($members, 'block'), true)) {
            throw new Exception(Exception::USER_UNAUTHORIZED, 'Private messages are paused in this conversation.');
        }
    }

    private function message(string $room, string $id): Document
    {
        if ($id === '') {
            return new Document();
        }
        $message = $this->get(self::MESSAGES, $id);

        return $message->getAttribute('project') === $this->project && $message->getAttribute('room') === $room
            ? $message
            : new Document();
    }

    private function write(callable $operation): mixed
    {
        return $this->db->getAuthorization()->skip(fn () => $this->db->withTransaction($operation));
    }

    private function get(string $collection, string $id, bool $forUpdate = false): Document
    {
        try {
            return $this->db->getDocument($collection, $id, forUpdate: $forUpdate);
        } catch (NotFound) {
            return new Document();
        }
    }

    private function find(string $collection, array $queries): array
    {
        try {
            return $this->db->find($collection, $queries);
        } catch (NotFound) {
            return [];
        }
    }

    private function findById(string $collection, array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $rows = $this->find($collection, [
            Query::equal('project', [$this->project]),
            Query::equal('$id', $ids),
            Query::limit(count($ids)),
        ]);

        $result = [];
        foreach ($rows as $row) {
            $result[$row->getId()] = $row;
        }

        return $result;
    }

    private function scopedId(string ...$parts): string
    {
        return substr(hash('sha256', self::pack([$this->project, $this->space, ...$parts])), 0, 32);
    }

    private function membershipId(string $room, string $key): string
    {
        return $this->scopedId('member', $room, $key);
    }

    private static function memberKey(string $sequence): string
    {
        return 'u'.$sequence;
    }

    private function reaction(Document $message, string $emoji): array
    {
        $reactions = self::unpack($message, 'reactions');
        $key = self::memberKey($this->me['key']);
        if ($emoji === '') {
            unset($reactions[$key]);
        } else {
            $reactions[$key] = $emoji;
        }

        return ['reactions' => self::pack($reactions)];
    }

    private static function messageText(string $value): string
    {
        $text = trim($value);
        if ($text === '' || ! self::validText($value, self::TEXT_LIMIT)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a message of up to 4000 characters.');
        }

        return $text;
    }

    private static function validText(string $value, int $length): bool
    {
        return mb_check_encoding($value, 'UTF-8') && ! str_contains($value, "\0") && mb_strlen($value, 'UTF-8') <= $length;
    }

    private static function pack(array $value): string
    {
        return json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    }

    private static function unpack(Document $document, string $key): array
    {
        return json_decode($document->getAttribute($key, '[]'), true, flags: JSON_THROW_ON_ERROR);
    }

    private function presentRoom(Document $room, ?Document $latest = null): array
    {
        $members = self::unpack($room, 'members');
        $me = $members[self::memberKey($this->me['key'])];
        $position = (int) $room->getAttribute('lastPosition');
        if ($latest === null && $room->getAttribute('lastMessage', '') !== '') {
            $latest = $this->message($room->getId(), $room->getAttribute('lastMessage'));
        }
        $typing = [];
        $readBy = [];
        $people = [];
        $now = time();
        foreach ($members as $member) {
            if ($member['left'] ?? false) {
                continue;
            }
            $people[] = ['id' => $member['id'], 'name' => $member['name']];
            if (($member['typingUntil'] ?? 0) > $now) {
                $typing[] = $member['id'];
            }
            if ($position > 0 && $member['readPosition'] === $position) {
                $readBy[] = $member['id'];
            }
        }
        $message = $latest?->getAttribute('room') === $room->getId() ? self::presentMessage($latest, $members) : null;

        return [
            'id' => $room->getId(),
            'kind' => $room->getAttribute('kind'),
            'title' => $room->getAttribute('title', ''),
            'members' => $people,
            'lastMessage' => $message,
            'updatedAt' => $message['createdAt'] ?? $room->getCreatedAt(),
            'unread' => (int) $me['unread'],
            'starredIds' => $me['stars'] ?? [],
            'pinned' => (bool) ($me['pin'] ?? false),
            'archived' => (bool) ($me['archive'] ?? false),
            'blockedByMe' => (bool) ($me['block'] ?? false),
            'canSend' => ! ($me['left'] ?? false) && ! in_array(true, array_column($members, 'block'), true),
            'muted' => (bool) ($me['mute'] ?? false),
            'typing' => $typing,
            'readBy' => $readBy,
        ];
    }

    private static function presentMessage(Document $row, array $members): array
    {
        $grouped = [];
        foreach (self::unpack($row, 'reactions') as $key => $emoji) {
            if (isset($members[$key])) {
                $grouped[$emoji][] = $members[$key]['id'];
            }
        }
        $reactions = [];
        foreach ($grouped as $emoji => $ids) {
            $reactions[] = ['emoji' => $emoji, 'userIds' => $ids];
        }

        return [
            'id' => $row->getId(),
            'senderId' => $members[self::memberKey($row->getAttribute('senderKey'))]['id'],
            'text' => $row->getAttribute('body', ''),
            'replyTo' => $row->getAttribute('replyTo', ''),
            'reactions' => $reactions,
            'createdAt' => $row->getCreatedAt(),
            'updatedAt' => $row->getUpdatedAt(),
            'deleted' => (bool) $row->getAttribute('deleted'),
            'edited' => (bool) $row->getAttribute('edited'),
            'revision' => (int) $row->getAttribute('revision'),
        ];
    }

    private function prepare(): void
    {
        $project = Attribute::string(key: 'project', size: 36, required: true);
        $space = Attribute::string(key: 'space', size: 4, required: true);
        $room = Attribute::string(key: 'room', size: 36, required: true);
        $collections = [
            Collection::create(
                id: self::ROOMS,
                attributes: [
                    $project,
                    $space,
                    Attribute::string(key: 'kind', size: 6, required: true),
                    Attribute::string(key: 'title', size: self::TITLE_LIMIT),
                    Attribute::text(key: 'members', size: 65535, required: true),
                    Attribute::bigInteger(key: 'lastPosition', required: true, signed: false),
                    Attribute::string(key: 'lastMessage', size: 36),
                ],
                indexes: [Index::key(key: 'chat_rooms_project', attributes: ['project'])],
            ),
            Collection::create(
                id: self::MEMBERSHIPS,
                attributes: [
                    $project,
                    $space,
                    $room,
                    Attribute::string(key: 'userKey', size: 36, required: true),
                ],
                indexes: [Index::key(key: 'chat_members_user', attributes: ['project', 'space', 'userKey'])],
            ),
            Collection::create(
                id: self::MESSAGES,
                attributes: [
                    $project,
                    $room,
                    Attribute::string(key: 'senderKey', size: 36, required: true),
                    Attribute::bigInteger(key: 'position', required: true, signed: false),
                    Attribute::text(key: 'body', size: 16000),
                    Attribute::string(key: 'replyTo', size: 36),
                    Attribute::text(key: 'reactions', size: 4096, required: true),
                    Attribute::boolean(key: 'deleted', required: true),
                    Attribute::boolean(key: 'edited', required: true),
                    Attribute::bigInteger(key: 'revision', required: true, signed: false),
                ],
                indexes: [Index::key(key: 'chat_messages_position', attributes: ['project', 'room', 'position'])],
            ),
        ];
        // Publish the rooms table last, after its messages and memberships can be written.
        foreach (array_reverse($collections) as $collection) {
            if ($this->db->findCollection($collection->getId()) !== null) {
                continue;
            }
            try {
                $this->db->createCollection($collection);
            } catch (Duplicate) {
                // Another request initialized this collection.
            }
        }
    }
}
