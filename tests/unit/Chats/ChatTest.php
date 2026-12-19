<?php

declare(strict_types=1);

namespace Tests\Unit\Chats;

use Appwrite\Extend\Exception;
use Appwrite\Messaging\Adapter\Realtime;
use Appwrite\Platform\Modules\Chats\Chat;
use Appwrite\Platform\Modules\Chats\ChatEvents;
use PHPUnit\Framework\TestCase;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\Duplicate;
use Utopia\Database\Exception\NotFound;
use Utopia\Database\PermissionType;
use Utopia\Database\Validator\Authorization;
use Utopia\Query\Method;

final class ChatTest extends TestCase
{
    private const ALICE = ['id' => 'alice', 'name' => 'Alice', 'key' => '101'];
    private const BOB = ['id' => 'bob', 'name' => 'Bob', 'key' => '202'];
    private const CHRIS = ['id' => 'chris', 'name' => 'Chris', 'key' => '303'];

    public function test_realtime_events_are_private_and_only_committed_changes_are_published(): void
    {
        $realtime = new class () extends Realtime {
            public array $events = [];

            public function send(string $projectId, array $payload, array $events, array $channels, array $roles, array $options = []): void
            {
                $this->events[] = [
                    'project' => $projectId,
                    'roles' => $roles,
                    'data' => compact('events', 'channels', 'payload'),
                    ...$options,
                ];
            }
        };
        $events = new ChatEvents(new Document(['$id' => 'demo', '$sequence' => '1']), $realtime);
        $db = new ChatDatabase();
        $alice = new Chat($db, '1', 'app', self::ALICE, $events);
        $bob = new Chat($db, '1', 'app', self::BOB, $events);
        $room = $alice->create('direct', '', [self::BOB])['id'];
        $bob->create('direct', '', [self::ALICE]);
        $message = $alice->send($room, 'Hello', '', 'retry');
        $alice->send($room, 'Hello', '', 'retry');
        $bob->update($room, 'star', $message['id']);
        $bob->update($room, 'mute', '1');
        $bob->update($room, 'read', $message['id']);
        $bob->update($room, 'read', $message['id']);
        self::assertSame([['room.created'], ['message.created'], ['message.read']], array_column(array_column($realtime->events, 'data'), 'events'));
        $event = $realtime->events[1];
        self::assertSame(['roomId' => $room, 'actorId' => 'alice', 'message' => $message], $event['data']['payload']);
        self::assertSame(['chats', 'chats.'.$room], $event['data']['channels']);
        self::assertArrayNotHasKey('chatAudience', $event['data']);

        foreach ([1 => '1:202', 2 => '1:999', 3 => '2:202', 4 => null] as $id => $identity) {
            $realtime->subscribe('demo', $id, 'all', ['user:bob'], ['chats'], [], 'bob');
            $realtime->connections[$id]['chatIdentity'] = $identity;
            $realtime->subscribe('demo', $id, 'one', ['user:bob'], ['chats.'.$room]);
        }
        $realtime->subscribe('demo', 5, 'all', ['user:chris'], ['chats'], [], 'chris');
        $realtime->connections[5]['chatIdentity'] = '1:303';
        self::assertSame([1 => ['all', 'one']], array_map(array_keys(...), $realtime->getSubscribers($event)));
        unset($event['chatAudience']);
        self::assertSame([], $realtime->getSubscribers($event));

        $group = $alice->create('group', 'Demo', [self::BOB, self::CHRIS])['id'];
        $bob->update($group, 'leave', '1');
        $alice->send($group, 'After leaving', '', 'next');
        self::assertSame([5], array_keys($realtime->getSubscribers(end($realtime->events))));
    }

    public function test_direct_room_is_idempotent_and_project_space_and_actor_are_isolated(): void
    {
        $database = new ChatDatabase();
        $alice = new Chat($database, '1', 'app', self::ALICE);
        $bob = new Chat($database, '1', 'app', self::BOB);

        $this->assertSame(['rooms' => [], 'more' => false], $alice->rooms());
        $room = $alice->create('direct', '', [self::BOB]);
        $id = $room['id'];
        $this->assertSame($id, $bob->create('direct', '', [self::ALICE])['id']);
        $this->assertSame([
            ['id' => 'alice', 'name' => 'Alice'],
            ['id' => 'bob', 'name' => 'Bob'],
        ], $room['members']);

        $group = $alice->create('group', 'Team', [self::BOB, self::CHRIS])['id'];
        $original = $alice->send($group, 'Original', '', 'original');
        $outsiders = [
            new Chat($database, '1', 'app', [...self::ALICE, 'key' => '405']),
            new Chat($database, '1', 'team', self::ALICE),
            new Chat($database, '2', 'app', self::ALICE),
        ];
        foreach ($outsiders as $outsider) {
            $this->assertSame([], $outsider->rooms()['rooms']);
            $this->assertError(Exception::DOCUMENT_NOT_FOUND, fn () => $outsider->messages($id));
            $this->assertError(Exception::DOCUMENT_NOT_FOUND, fn () => $outsider->change($group, $original['id'], 'edit', 'Hijacked', 1));
            $this->assertError(Exception::GENERAL_CURSOR_NOT_FOUND, fn () => $outsider->rooms($group));
        }
        $this->assertError(Exception::DOCUMENT_NOT_FOUND, fn () => $bob->change($group, $original['id'], 'delete', '', 1));
    }

    public function test_message_idempotency_replies_edits_and_retractions(): void
    {
        $database = new ChatDatabase();
        $alice = new Chat($database, '1', 'app', self::ALICE);
        $bob = new Chat($database, '1', 'app', self::BOB);
        $room = $alice->create('direct', '', [self::BOB])['id'];
        $other = $alice->create('group', 'Other', [self::BOB])['id'];
        $message = $alice->send($room, 'أهلاً', '', 'same-token');

        $this->assertSame($message, $alice->send($room, 'Ignored retry body', '', 'same-token'));
        $reply = $bob->send($room, 'Hello', $message['id'], 'same-token');
        $this->assertNotSame($message['id'], $reply['id']);
        $this->assertSame($message['id'], $reply['replyTo']);
        $this->assertError(Exception::DOCUMENT_NOT_FOUND, fn () => $bob->send($other, 'Bad reply', $message['id'], 'bad-reply'));

        $reacted = $bob->change($room, $message['id'], 'react', '👍', 0);
        $reacted = $alice->change($room, $message['id'], 'react', '👍', 0);
        $this->assertSame([['emoji' => '👍', 'userIds' => ['bob', 'alice']]], $reacted['reactions']);
        $this->assertSame(1, $reacted['revision']);
        $changedReaction = $bob->change($room, $message['id'], 'react', '❤️', 0);
        $this->assertCount(2, $changedReaction['reactions']);
        $cleared = $bob->change($room, $message['id'], 'react', '', 0);
        $this->assertSame([['emoji' => '👍', 'userIds' => ['alice']]], $cleared['reactions']);

        $edit = $alice->change($room, $message['id'], 'edit', 'New text', 1);
        $this->assertSame(2, $edit['revision']);
        $this->assertTrue($edit['edited']);
        $this->assertSame('New text', $edit['text']);
        $this->assertError(Exception::DOCUMENT_UPDATE_CONFLICT, fn () => $alice->change($room, $message['id'], 'delete', '', 1));

        $deleted = $alice->change($room, $message['id'], 'delete', '', 2);
        $this->assertSame('', $deleted['text']);
        $this->assertSame([], $deleted['reactions']);
        $this->assertTrue($deleted['deleted']);
        $this->assertError(Exception::GENERAL_ARGUMENT_INVALID, fn () => $bob->change($room, $message['id'], 'react', '👍', 0));
        $this->assertCount(2, $bob->messages($room)['messages']);
        $this->assertSame($reply, $bob->rooms()['rooms'][0]['lastMessage']);
    }

    public function test_blocking_stops_private_interactions_and_leaving_a_group_revokes_history(): void
    {
        $database = new ChatDatabase();
        $alice = new Chat($database, '1', 'app', self::ALICE);
        $bob = new Chat($database, '1', 'app', self::BOB);
        $direct = $alice->create('direct', '', [self::BOB])['id'];
        $sent = $bob->send($direct, 'Previous note', '', 'first');
        $this->assertTrue($alice->update($direct, 'block', '1')['blockedByMe']);
        $this->assertFalse($bob->messages($direct)['room']['canSend']);
        $this->assertFalse($bob->update($direct, 'block', '0')['canSend']);
        $this->assertFalse($bob->create('direct', '', [self::ALICE])['canSend']);
        $this->assertError(Exception::USER_UNAUTHORIZED, fn () => $bob->send($direct, 'Blocked', '', 'another'));
        $this->assertError(Exception::USER_UNAUTHORIZED, fn () => $bob->change($direct, $sent['id'], 'edit', 'Blocked', 1));
        $this->assertError(Exception::USER_UNAUTHORIZED, fn () => $bob->change($direct, $sent['id'], 'react', '👍', 1));
        $this->assertError(Exception::USER_UNAUTHORIZED, fn () => $alice->update($direct, 'typing', '1'));
        $this->assertTrue($alice->update($direct, 'block', '0')['canSend']);
        $this->assertError(Exception::GENERAL_ARGUMENT_INVALID, fn () => $bob->update($direct, 'leave', '1'));
        $room = $alice->create('group', 'Friends', [self::BOB, self::CHRIS])['id'];
        $bob->send($room, 'Farewell', '', 'bye');
        $this->assertError(Exception::GENERAL_ARGUMENT_INVALID, fn () => $bob->update($room, 'block', '1'));
        $bob->update($room, 'leave', '1');
        $this->assertCount(1, $bob->rooms()['rooms']);
        $this->assertError(Exception::DOCUMENT_NOT_FOUND, fn () => $bob->messages($room));
        $this->assertError(Exception::DOCUMENT_NOT_FOUND, fn () => $bob->send($room, 'No access', '', 'denied'));
        $this->assertSame('bob', $alice->messages($room)['messages'][0]['senderId']);
        $this->assertCount(2, $alice->messages($room)['room']['members']);
    }

    public function test_stars_are_private_bounded_and_follow_edits_and_deletions_across_pages(): void
    {
        $database = new ChatDatabase();
        $alice = new Chat($database, '1', 'app', self::ALICE);
        $bob = new Chat($database, '1', 'app', self::BOB);
        $room = $alice->create('direct', '', [self::BOB])['id'];
        $other = $alice->create('group', 'Other', [self::BOB])['id'];
        $id = $alice->send($room, 'old', '', '1')['id'];
        $this->assertSame([$id], $bob->update($room, 'star', $id)['starredIds']);
        $this->assertSame([$id], $bob->update($room, 'star', $id)['starredIds']);
        $this->assertSame([], $alice->messages($room)['room']['starredIds']);
        $this->assertSame([], $alice->messages($room, '', 'starred')['messages']);
        $this->assertError(Exception::DOCUMENT_NOT_FOUND, fn () => $bob->update($other, 'star', $id));

        for ($n = 1; $n <= 41; $n++) {
            $next = $alice->send($room, 'new', '', "next-{$n}")['id'];
            if ($n < Chat::STAR_LIMIT) {
                $bob->update($room, 'star', $next);
            }
        }
        $this->assertError(Exception::GENERAL_ARGUMENT_INVALID, fn () => $bob->update($room, 'star', $next));
        $this->assertNotContains($id, array_column($bob->messages($room)['messages'], 'id'));
        $alice->change($room, $id, 'edit', 'updated', 1);
        $saved = $bob->messages($room, '', 'starred');
        $this->assertFalse($saved['more']);
        $this->assertCount(Chat::STAR_LIMIT, $saved['messages']);
        $this->assertSame('updated', $saved['messages'][Chat::STAR_LIMIT - 1]['text']);
        $alice->change($room, $id, 'delete', '', 2);
        $this->assertNotContains($id, $bob->messages($room)['room']['starredIds']);
        $this->assertError(Exception::DOCUMENT_NOT_FOUND, fn () => $bob->update($room, 'star', $id));
        $bob->update($room, 'star', $next);
        $this->assertNotContains($next, $bob->update($room, 'unstar', $next)['starredIds']);
    }

    public function test_read_progress_preferences_and_typing_are_member_scoped(): void
    {
        $database = new ChatDatabase();
        $alice = new Chat($database, '1', 'app', self::ALICE);
        $bob = new Chat($database, '1', 'app', self::BOB);
        $room = $alice->create('direct', '', [self::BOB])['id'];

        $first = $alice->send($room, 'First', '', 'first');
        $bob->send($room, 'Own message', '', 'own');
        $latest = $alice->send($room, 'Latest', '', 'latest');
        $this->assertSame(2, $bob->messages($room)['room']['unread']);
        $this->assertSame(1, $alice->messages($room)['room']['unread']);
        $this->assertSame(1, $bob->update($room, 'read', $first['id'])['unread']);
        $this->assertSame(0, $bob->update($room, 'read', $latest['id'])['unread']);
        $this->assertSame(0, $bob->update($room, 'read', $first['id'])['unread']);
        $this->assertSame(['bob'], $alice->messages($room)['room']['readBy']);

        $this->assertTrue($bob->update($room, 'archive', '1')['archived']);
        $this->assertTrue($bob->update($room, 'mute', '1')['muted']);
        $this->assertTrue($bob->update($room, 'pin', '1')['pinned']);
        $this->assertFalse($alice->messages($room)['room']['archived']);
        $this->assertFalse($alice->messages($room)['room']['muted']);
        $this->assertFalse($alice->messages($room)['room']['pinned']);
        $this->assertFalse($bob->update($room, 'pin', '0')['pinned']);
        $bob->update($room, 'typing', '1');
        $this->assertSame(['bob'], $alice->messages($room)['room']['typing']);
        $bob->send($room, 'Clears typing', '', 'clear');
        $this->assertSame([], $alice->messages($room)['room']['typing']);
    }

    public function test_after_cursor_delivers_new_messages_in_order_without_gaps_or_cross_room_reads(): void
    {
        $db = new ChatDatabase();
        $alice = new Chat($db, '1', 'app', self::ALICE);
        $bob = new Chat($db, '1', 'app', self::BOB);
        $id = $alice->create('direct', '', [self::BOB])['id'];
        $other = $alice->create('group', 'Group', [self::BOB])['id'];
        $start = $alice->send($id, 'Start', '', 'start')['id'];
        $alice->change($id, $start, 'delete', '', 1);
        $ids = [];
        foreach (range(1, 44) as $n) {
            $ids[] = $alice->send($id, (string) $n, '', 'batch'.$n)['id'];
        }
        $first = $bob->messages($id, after: $start);
        self::assertTrue($first['more']);
        self::assertSame(array_slice($ids, 0, 40), array_column($first['messages'], 'id'));
        $second = $bob->messages($id, after: $ids[39]);
        self::assertFalse($second['more']);
        self::assertSame(array_slice($ids, 40), array_column($second['messages'], 'id'));
        self::assertSame([], $bob->messages($id, after: $ids[43])['messages']);
        $this->assertError(Exception::GENERAL_CURSOR_NOT_FOUND, fn () => $bob->messages($other, after: $start));
        $this->assertError(Exception::GENERAL_ARGUMENT_INVALID, fn () => $bob->messages($id, $ids[1], after: $start));
        $this->assertError(Exception::GENERAL_ARGUMENT_INVALID, fn () => $bob->messages($id, view: 'starred', after: $start));
    }

    public function test_rooms_messages_and_cleanup_are_bounded_and_project_scoped(): void
    {
        $database = new ChatDatabase();
        $alice = new Chat($database, '1', 'app', self::ALICE);
        $other = new Chat($database, '2', 'team', self::ALICE);
        $otherId = $other->create('direct', '', [self::BOB])['id'];
        $room = $alice->create('direct', '', [self::BOB])['id'];
        $roomIds = [$room];
        $messageIds = [];
        foreach (range(1, 40) as $index) {
            $roomIds[] = $alice->create('group', 'Group '.$index, [self::BOB])['id'];
            $messageIds[] = $alice->send($room, 'Message '.$index, '', (string) $index)['id'];
        }
        $messageIds[] = $alice->send($room, 'Last message', '', 'latest')['id'];

        $first = $alice->rooms();
        $this->assertTrue($first['more']);
        $expected = [$room, ...array_reverse(array_slice($roomIds, 1))];
        $this->assertSame(array_slice($expected, 0, 40), array_column($first['rooms'], 'id'));
        $this->assertSame(['rooms' => [$alice->messages($roomIds[1])['room']], 'more' => false], $alice->rooms($first['rooms'][39]['id']));

        $latest = $alice->messages($room);
        $this->assertTrue($latest['more']);
        $this->assertSame(array_slice($messageIds, 1), array_column($latest['messages'], 'id'));
        $older = $alice->messages($room, $latest['messages'][0]['id']);
        $this->assertFalse($older['more']);
        $this->assertSame([$messageIds[0]], array_column($older['messages'], 'id'));

        Chat::deleteProject($database, '1');
        $this->assertSame([], $alice->rooms()['rooms']);
        $this->assertError(Exception::DOCUMENT_NOT_FOUND, fn () => $alice->messages($room));
        $this->assertSame($otherId, $other->rooms()['rooms'][0]['id']);
    }

    public function test_empty_and_oversized_messages_duplicate_participants_and_invalid_actions_are_rejected(): void
    {
        $alice = new Chat(new ChatDatabase(), '1', 'app', self::ALICE);
        $this->assertError(Exception::GENERAL_ARGUMENT_INVALID, fn () => $alice->create('group', 'Group', [self::ALICE]));
        $this->assertError(Exception::GENERAL_ARGUMENT_INVALID, fn () => $alice->create('group', '', [self::BOB]));
        $room = $alice->create('direct', '', [self::BOB])['id'];
        $this->assertError(Exception::GENERAL_ARGUMENT_INVALID, fn () => $alice->send($room, '   ', '', 'blank'));
        $this->assertError(Exception::GENERAL_ARGUMENT_INVALID, fn () => $alice->send($room, str_repeat('م', 4001), '', 'large'));
        $this->assertError(Exception::GENERAL_ARGUMENT_INVALID, fn () => $alice->update($room, 'pin', 'true'));
    }

    private function assertError(string $type, callable $action): void
    {
        try {
            $action();
            $this->fail("Expected error {$type}.");
        } catch (Exception $error) {
            $this->assertSame($type, $error->getType());
        }
    }
}

final class ChatDatabase extends Database
{
    private Authorization $access;
    private array $collections = [];
    private array $rows = [];
    private int $sequence = 0;
    private bool $transaction = false;

    public function __construct()
    {
        $this->access = new Authorization();
    }

    public function getAuthorization(): Authorization
    {
        return $this->access;
    }

    public function withTransaction(callable $callback): mixed
    {
        $snapshot = $this->rows;
        $this->transaction = true;
        try {
            return $callback();
        } catch (\Throwable $error) {
            $this->rows = $snapshot;
            throw $error;
        } finally {
            $this->transaction = false;
        }
    }

    public function findCollection(string $collection): ?Collection
    {
        return $this->collections[$collection] ?? null;
    }

    public function createCollection(Collection $collection): Collection
    {
        $this->collections[$collection->getId()] = $collection;
        $this->rows[$collection->getId()] = [];

        return $collection;
    }

    public function getDocument(string $collection, string $id, array $queries = [], bool $forUpdate = false): Document
    {
        if ($forUpdate && ! $this->transaction) {
            throw new \LogicException('Write locks require a transaction.');
        }
        if (! isset($this->rows[$collection])) {
            throw new NotFound();
        }

        return clone ($this->rows[$collection][$id] ?? new Document());
    }

    public function createDocument(string $collection, Document $document): Document
    {
        if (! isset($this->rows[$collection])) {
            throw new NotFound();
        }
        if (isset($this->rows[$collection][$document->getId()])) {
            throw new Duplicate();
        }
        $document = clone $document;
        $document->setAttributes([
            '$sequence' => (string) ++$this->sequence,
            '$createdAt' => '2026-12-19T13:00:00.000+00:00',
            '$updatedAt' => $this->timestamp(),
        ]);
        $this->rows[$collection][$document->getId()] = $document;

        return clone $document;
    }

    public function createDocuments(string $collection, array $documents, int $batchSize = self::BATCH_SIZE, ?callable $onNext = null): int
    {
        foreach ($documents as $document) {
            $this->createDocument($collection, $document);
        }

        return count($documents);
    }

    private function timestamp(): string
    {
        return sprintf('2026-12-19T13:00:00.%06d+00:00', $this->sequence);
    }

    public function updateDocuments(string $collection, Document $updates, array $queries = [], int $batchSize = self::BATCH_SIZE, ?callable $onNext = null): int
    {
        $rows = $this->find($collection, $queries);
        $this->sequence++;
        $updates->setAttribute('$updatedAt', $this->timestamp());
        foreach ($rows as $row) {
            $this->updateDocument($collection, $row->getId(), $updates);
        }

        return count($rows);
    }

    public function updateDocument(string $collection, string $id, Document $document): Document
    {
        $saved = $this->getDocument($collection, $id);
        $saved->setAttributes($document->getArrayCopy());
        $this->rows[$collection][$id] = $saved;

        return clone $saved;
    }

    public function find(string $collection, array $queries = [], PermissionType $forPermission = PermissionType::Read): array
    {
        if (! isset($this->rows[$collection])) {
            throw new NotFound();
        }
        $rows = array_values($this->rows[$collection]);
        $limit = null;
        foreach ($queries as $query) {
            $attribute = $query->getAttribute();
            if ($query->getMethod() === Method::OrderAsc) {
                usort($rows, static fn (Document $left, Document $right): int => $left->getAttribute($attribute) <=> $right->getAttribute($attribute));
                continue;
            }
            if ($query->getMethod() === Method::OrderDesc) {
                usort($rows, static fn (Document $left, Document $right): int => $right->getAttribute($attribute) <=> $left->getAttribute($attribute));
                continue;
            }
            if ($query->getMethod() === Method::Limit) {
                $limit = $query->getValue();
                continue;
            }

            $rows = array_values(array_filter($rows, static function (Document $row) use ($query, $attribute): bool {
                return match ($query->getMethod()) {
                    Method::Equal => in_array($row->getAttribute($attribute), $query->getValues(), true),
                    Method::NotEqual => ! in_array($row->getAttribute($attribute), $query->getValues(), true),
                    Method::GreaterThan => $row->getAttribute($attribute) > $query->getValue(),
                    Method::LessThan => $row->getAttribute($attribute) < $query->getValue(),
                    Method::CursorAfter => $row->getUpdatedAt() < $query->getValue()->getUpdatedAt(),
                    default => throw new \LogicException('Unexpected query '.$query->getMethod()->value),
                };
            }));
        }

        return array_slice($rows, 0, $limit);
    }

    public function count(string $collection, array $queries = [], ?int $max = null): int
    {
        return count($this->find($collection, $queries));
    }

    public function deleteDocument(string $collection, string $id): bool
    {
        unset($this->rows[$collection][$id]);

        return true;
    }

    public function deleteDocuments(string $collection, array $queries = [], int $batchSize = self::BATCH_SIZE, ?callable $onNext = null): int
    {
        $rows = $this->find($collection, $queries);
        foreach ($rows as $document) {
            unset($this->rows[$collection][$document->getId()]);
        }

        return count($rows);
    }
}
