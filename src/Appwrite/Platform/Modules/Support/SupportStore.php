<?php

namespace Appwrite\Platform\Modules\Support;

use Appwrite\Extend\Exception;
use Utopia\Database\Attribute;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\Duplicate;
use Utopia\Database\Exception\NotFound;
use Utopia\Database\Filter;
use Utopia\Database\Id;
use Utopia\Database\Index;
use Utopia\Database\Query;
use Utopia\System\System;

final class SupportStore
{
    private const CENTERS = 'supportCenters';

    private const ROOMS = 'supportConversations';

    private const MESSAGES = 'supportMessages';

    public static function deleteProject(Database $db, string $project): void
    {
        $db->getAuthorization()->skip(function () use ($db, $project) {
            $scope = [Query::equal('project', [$project])];
            if (self::hasCollection($db, self::ROOMS)) {
                $hasMessages = self::hasCollection($db, self::MESSAGES);
                while ($rooms = $db->find(self::ROOMS, [...$scope, Query::limit(50)])) {
                    foreach ($rooms as $room) {
                        if ($hasMessages) {
                            $db->deleteDocuments(self::MESSAGES, [Query::equal('conversation', [$room->getId()])]);
                        }
                        $db->deleteDocument(self::ROOMS, $room->getId());
                    }
                }
            }
            if (self::hasCollection($db, self::CENTERS)) {
                $db->deleteDocuments(self::CENTERS, $scope);
            }
        });
    }

    public static function releaseAgent(Database $db, string $project, string $agent): void
    {
        if (self::hasCollection($db, self::ROOMS)) {
            $db->updateDocuments(self::ROOMS, new Document(['agentId' => '', 'agent' => '', 'call' => []]), [
                Query::equal('project', [$project]), Query::equal('agentId', [$agent]),
            ]);
        }
    }

    public function __construct(
        private Database $db,
        private string $project,
        private Document $actor,
        private bool $operator,
        private bool $canManage = false,
        private bool $employee = false,
    ) {}

    private function name(): string
    {
        return trim($this->actor->getAttribute('name', '')) ?: ($this->operator ? 'Support agent' : 'Customer');
    }

    private function actorId(): string
    {
        return ($this->employee ? 'project:' : '').$this->actor->getSequence();
    }

    private function prepare(bool $create = false): bool
    {
        if (self::hasCollection($this->db, self::MESSAGES)) {
            return true;
        }

        if (! $this->operator && ! $create) {
            return false;
        }

        $collections = [
            self::CENTERS => [
                [
                    Attribute::string(key: 'project', size: 36, required: true),
                    Attribute::string(key: 'name', size: 128, required: true),
                ],
                [Index::key(key: 'project_center', attributes: ['project'])],
            ],
            self::ROOMS => [
                [
                    Attribute::string(key: 'project', size: 36, required: true),
                    Attribute::string(key: 'centerId', size: 36, required: true),
                    Attribute::string(key: 'customerId', size: 36, required: true),
                    Attribute::string(key: 'customer', size: 320, required: true),
                    Attribute::string(key: 'agentId', size: 36, default: ''),
                    Attribute::string(key: 'agent', size: 320, default: ''),
                    Attribute::string(key: 'title', size: 160, required: true),
                    Attribute::string(key: 'call', size: 65_536, default: [], filters: [Filter::Json]),
                ],
                [
                    Index::key(key: 'project_center', attributes: ['project', 'centerId']),
                    Index::key(key: 'project_customer', attributes: ['project', 'customerId']),
                ],
            ],
            self::MESSAGES => [
                [
                    Attribute::string(key: 'conversation', size: 36, required: true),
                    Attribute::string(key: 'name', size: 320, required: true),
                    Attribute::string(key: 'sender', size: 16, required: true),
                    Attribute::string(key: 'text', size: 4000, required: true),
                ],
                [Index::key(key: 'conversation_messages', attributes: ['conversation'])],
            ],
        ];

        foreach ($collections as $id => [$attributes, $indexes]) {
            if (self::hasCollection($this->db, $id)) {
                continue;
            }

            try {
                $this->db->createCollection(Collection::create(id: $id, attributes: $attributes, indexes: $indexes));
            } catch (Duplicate) {
                // Another operator initialized this collection.
            }
        }

        return true;
    }

    private static function hasCollection(Database $db, string $id): bool
    {
        try {
            return ! $db->getCollection($id)->isEmpty();
        } catch (NotFound) {
            return false;
        }
    }

    private function access(string $id, bool $lock = false): Document
    {
        $room = $this->db->getDocument(self::ROOMS, $id, forUpdate: $lock);
        if ($room->isEmpty() || $room->getAttribute('project') !== $this->project
            || (! $this->operator && $room->getAttribute('customerId') !== $this->actorId())) {
            throw new Exception(Exception::DOCUMENT_NOT_FOUND);
        }

        return $room;
    }

    public function requireCenter(string $id): void
    {
        $this->db->getAuthorization()->skip(function () use ($id) {
            $this->prepare();
            $this->center($id);
        });
    }

    private function center(string $id): Document
    {
        $center = $this->db->getDocument(self::CENTERS, $id);
        if ($center->isEmpty() || $center->getAttribute('project') !== $this->project) {
            throw new Exception(Exception::DOCUMENT_NOT_FOUND);
        }

        return $center;
    }

    private function activeCall(Document $room): array
    {
        $call = $room->getAttribute('call', []);
        if (($call['expires'] ?? 0) <= time()) {
            return [];
        }

        return $call;
    }

    private function assignedAgent(Document $room): string
    {
        $agentId = $room->getAttribute('agentId', '');
        // An old Console assignment can be picked up from the employee queue
        // as soon as its call ends.
        if ($this->employee && ! str_starts_with($agentId, 'project:') && $this->activeCall($room) === []) {
            return '';
        }

        return $agentId;
    }

    private function room(Document $room, bool $details = false): array
    {
        $agentId = $this->assignedAgent($room);
        $out = [
            'id' => $room->getId(),
            'centerId' => $room->getAttribute('centerId'),
            'customer' => $room->getAttribute('customer'),
            'agent' => $agentId === '' ? '' : $room->getAttribute('agent', ''),
            'agentIsMe' => $this->operator && $agentId === $this->actorId(),
            'assigned' => $agentId !== '',
            'title' => $room->getAttribute('title'),
            'updatedAt' => $room->getUpdatedAt(),
        ];
        if ($details && (! $this->operator || $out['agentIsMe'])) {
            $out['call'] = $this->activeCall($room) ?: null;
        }
        if (! $this->operator) {
            $out['incoming'] = ($this->activeCall($room)['state'] ?? '') === 'ringing';
        }

        return $out;
    }

    private function iceServers(): array
    {
        $servers = [['urls' => System::getEnv('_APP_SUPPORT_STUN_URL', 'stun:stun.l.google.com:19302')]];
        $turnUrl = System::getEnv('_APP_SUPPORT_TURN_URL', '');
        $secret = System::getEnv('_APP_SUPPORT_TURN_SECRET', '');
        if ($turnUrl !== '' && $secret !== '') {
            $username = (time() + 3600).':'.$this->project.':'.$this->actorId();
            $servers[] = [
                'urls' => $turnUrl,
                'username' => $username,
                'credential' => base64_encode(hash_hmac('sha1', $username, $secret, true)),
            ];
        }

        return $servers;
    }

    public function overview(string $centerId, string $before): array
    {
        return $this->db->getAuthorization()->skip(function () use ($centerId, $before) {
            $result = [
                'operator' => $this->operator, 'name' => $this->name(),
                'canManage' => $this->canManage, 'employee' => $this->employee,
                'iceServers' => $this->iceServers(), 'centers' => [], 'conversations' => [], 'before' => null,
            ];
            if (! $this->prepare()) {
                return $result;
            }

            $centerQueries = [Query::equal('project', [$this->project]), Query::limit(100)];

            $result['centers'] = array_map(
                static fn (Document $center) => ['id' => $center->getId(), 'name' => $center->getAttribute('name')],
                $this->db->find(self::CENTERS, $centerQueries)
            );
            $queries = [Query::equal('project', [$this->project]), Query::orderDesc('$updatedAt'), Query::orderDesc('$sequence'), Query::limit(51)];
            if (! $this->operator) {
                $queries[] = Query::equal('customerId', [$this->actorId()]);
            }
            if ($centerId !== '') {
                $queries[] = Query::equal('centerId', [$centerId]);
            }
            if ($before !== '') {
                $queries[] = Query::cursorAfter($this->access($before));
            }
            $rooms = $this->db->find(self::ROOMS, $queries);
            $result['before'] = count($rooms) > 50 ? $rooms[49]->getId() : null;
            $result['conversations'] = array_map(fn (Document $room) => $this->room($room), array_slice($rooms, 0, 50));

            return $result;
        });
    }

    public function createCenter(string $name): array
    {
        if (! $this->canManage) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }
        $name = trim($name);
        if ($name === '') {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter the support center name.');
        }

        return $this->db->getAuthorization()->skip(function () use ($name) {
            $this->prepare();
            $center = $this->db->createDocument(self::CENTERS, new Document([
                '$id' => Id::unique(), 'project' => $this->project, 'name' => $name,
            ]));

            return ['id' => $center->getId(), 'name' => $name];
        });
    }

    public function createConversation(string $centerId, string $title, string $text): array
    {
        if ($this->operator) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }
        $title = trim($title);
        $text = $this->validateText($text);
        if ($title === '') {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a conversation subject.');
        }

        $this->db->getAuthorization()->skip(fn () => $this->prepare(create: true));

        return $this->db->getAuthorization()->skip(fn () => $this->db->withTransaction(function () use ($centerId, $title, $text) {
            if ($centerId !== '') {
                $this->center($centerId);
            }
            $room = $this->db->createDocument(self::ROOMS, new Document([
                '$id' => Id::unique(), 'project' => $this->project, 'centerId' => $centerId,
                'customerId' => $this->actorId(), 'customer' => $this->name(), 'title' => $title,
            ]));
            $this->message($room, $text);

            return $this->room($room);
        }));
    }

    public function conversation(string $id, string $before): array
    {
        return $this->db->getAuthorization()->skip(function () use ($id, $before) {
            if (! $this->prepare()) {
                throw new Exception(Exception::DOCUMENT_NOT_FOUND);
            }
            $room = $this->access($id);
            $queries = [Query::equal('conversation', [$id]), Query::orderDesc('$sequence'), Query::limit(51)];
            if ($before !== '') {
                $cursor = $this->db->getDocument(self::MESSAGES, $before);
                if ($cursor->isEmpty() || $cursor->getAttribute('conversation') !== $id) {
                    throw new Exception(Exception::DOCUMENT_NOT_FOUND);
                }
                $queries[] = Query::cursorAfter($cursor);
            }
            $messages = $this->db->find(self::MESSAGES, $queries);
            $next = count($messages) > 50 ? $messages[49]->getId() : null;

            return [
                ...$this->room($room, details: true),
                'messages' => array_map($this->messageData(...), array_reverse(array_slice($messages, 0, 50))),
                'before' => $next,
            ];
        });
    }

    private function validateText(string $text): string
    {
        $text = trim($text);
        if ($text === '' || mb_strlen($text) > 4000) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a message of at most 4,000 characters.');
        }

        return $text;
    }

    private function messageData(Document $message): array
    {
        return [
            'id' => $message->getId(), 'name' => $message->getAttribute('name'),
            'sender' => $message->getAttribute('sender'), 'text' => $message->getAttribute('text'),
            'createdAt' => $message->getCreatedAt(),
        ];
    }

    private function message(Document $room, string $text): array
    {
        $message = $this->db->createDocument(self::MESSAGES, new Document([
            '$id' => Id::unique(), 'conversation' => $room->getId(), 'name' => $this->name(),
            'sender' => $this->operator ? 'agent' : 'customer', 'text' => $text,
        ]));

        return $this->messageData($message);
    }

    private function claim(Document $room): void
    {
        $agent = $this->assignedAgent($room);
        if ($agent !== '' && $agent !== $this->actorId()) {
            throw new Exception(Exception::GENERAL_RESOURCE_LOCKED, 'This conversation is assigned to another agent.');
        }
        $room->setAttribute('agentId', $this->actorId())->setAttribute('agent', $this->name());
    }

    public function reply(string $id, string $text): array
    {
        $text = $this->validateText($text);

        return $this->update($id, function (Document $room) use ($text) {
            if ($this->operator) {
                $this->claim($room);
            }

            return $this->message($room, $text);
        });
    }

    public function assignment(string $id, bool $assigned): array
    {
        if (! $this->operator) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        return $this->update($id, function (Document $room) use ($assigned) {
            $this->claim($room);
            if (! $assigned) {
                $room->setAttribute('agentId', '')->setAttribute('agent', '')->setAttribute('call', []);
            }

            return $this->room($room);
        });
    }

    public function updateCall(string $id, string $operation, string $callId, string $media, string $sdp): array
    {
        return $this->update($id, function (Document $room) use ($operation, $callId, $media, $sdp) {
            $call = $this->activeCall($room);
            if ($operation === 'invite') {
                if (! $this->operator) {
                    throw new Exception(Exception::USER_UNAUTHORIZED);
                }
                if ($call !== []) {
                    throw new Exception(Exception::GENERAL_RESOURCE_LOCKED, 'There is already an active call.');
                }
                $this->claim($room);
                $call = [
                    'id' => Id::unique(), 'state' => 'ringing', 'media' => $media,
                    'offer' => $this->sdp($sdp), 'answer' => null, 'expires' => time() + 90,
                ];
            } else {
                if ($this->operator && $room->getAttribute('agentId') !== $this->actorId()) {
                    throw new Exception(Exception::USER_UNAUTHORIZED);
                }
                if (($call['id'] ?? '') !== $callId || $callId === '') {
                    throw new Exception(Exception::DOCUMENT_NOT_FOUND);
                }
                if ($operation === 'answer') {
                    if ($this->operator || $call['state'] !== 'ringing') {
                        throw new Exception(Exception::USER_UNAUTHORIZED);
                    }
                    $call['answer'] = $this->sdp($sdp);
                    $call['state'] = 'connected';
                    $call['expires'] = time() + 14_400;
                } else {
                    $call = [];
                }
            }
            $room->setAttribute('call', $call);

            return ['call' => $call ?: null];
        });
    }

    private function sdp(string $value): string
    {
        if (! str_starts_with($value, 'v=0') || ! str_contains($value, "\nm=audio")) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Invalid WebRTC session description.');
        }

        return $value;
    }

    private function update(string $id, callable $change): array
    {
        return $this->db->getAuthorization()->skip(fn () => $this->db->withTransaction(function () use ($id, $change) {
            if ($this->employee && SupportRoster::activeInProject($this->db, $this->project, $this->actor, lock: true) === null) {
                throw new Exception(Exception::USER_UNAUTHORIZED);
            }
            $room = $this->access($id, lock: true);
            $result = $change($room);
            $this->db->updateDocument(self::ROOMS, $id, new Document([
                'agentId' => $room->getAttribute('agentId'),
                'agent' => $room->getAttribute('agent'),
                'call' => $room->getAttribute('call'),
            ]));

            return $result;
        }));
    }
}
