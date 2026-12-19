<?php

declare(strict_types=1);

namespace Tests\Unit\ProjectFeedback;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\ProjectFeedback\Inbox;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\NotFound;
use Utopia\Database\Validator\Authorization;
use Utopia\Query\Method;

final class InboxTest extends TestCase
{
    public function test_opt_in_and_opt_out_keep_the_inbox_available_to_admins(): void
    {
        $inbox = new Inbox($this->database(), '1');

        $this->assertSame(['enabled' => false, 'revision' => 0, 'items' => [], 'more' => false], $inbox->list(''));
        $this->assertError(Exception::GENERAL_SERVICE_DISABLED, fn () => $inbox->submit(5, ''));
        $this->assertSame(['enabled' => true, 'revision' => 1], $inbox->updateSettings(true, 0));
        $this->assertError(Exception::DOCUMENT_UPDATE_CONFLICT, fn () => $inbox->updateSettings(false, 0));

        $id = $inbox->submit(5, 'أهلاً');
        $this->assertSame(['enabled' => false, 'revision' => 2], $inbox->updateSettings(false, 1));
        $this->assertError(Exception::GENERAL_SERVICE_DISABLED, fn () => $inbox->submit(3, ''));
        $items = $inbox->list('')['items'];
        $this->assertSame([[
            'id' => $id,
            'rating' => 5,
            'comment' => 'أهلاً',
            'status' => 'new',
            'createdAt' => '2026-12-19T11:00:00.000+00:00',
            'updatedAt' => '2026-12-19T11:00:00.000+00:00',
            'revision' => 1,
        ]], $items);
    }

    public function test_update_and_delete_use_the_current_revision_and_project(): void
    {
        $db = $this->database();
        $inbox = new Inbox($db, '1');
        $other = new Inbox($db, '2');
        $inbox->updateSettings(true, 0);
        $id = $inbox->submit(3, '');

        $this->assertSame([], $other->list('')['items']);
        $this->assertError(Exception::GENERAL_CURSOR_NOT_FOUND, fn () => $other->list($id));
        $this->assertError(Exception::DOCUMENT_NOT_FOUND, fn () => $other->update($id, 'reviewing', 1));
        $this->assertError(Exception::DOCUMENT_NOT_FOUND, fn () => $other->delete($id, 1));
        $this->assertError(Exception::GENERAL_ARGUMENT_INVALID, fn () => $inbox->update($id, 'unknown', 1));

        $updated = $inbox->update($id, 'reviewing', 1);
        $this->assertSame('reviewing', $updated['status']);
        $this->assertSame(2, $updated['revision']);
        $this->assertError(Exception::DOCUMENT_UPDATE_CONFLICT, fn () => $inbox->update($id, 'resolved', 1));
        $this->assertError(Exception::DOCUMENT_UPDATE_CONFLICT, fn () => $inbox->delete($id, 1));
        $inbox->delete($id, 2);
        $this->assertSame([], $inbox->list('')['items']);
        $this->assertError(Exception::GENERAL_CURSOR_NOT_FOUND, fn () => $inbox->list($id));
    }

    public function test_pages_are_newest_first_and_cleanup_is_project_scoped(): void
    {
        $db = $this->database();
        $inbox = new Inbox($db, '1');
        $other = new Inbox($db, '2');
        $inbox->updateSettings(true, 0);
        $other->updateSettings(true, 0);
        $otherId = $other->submit(5, '');
        $ids = array_map(fn (int $index): string => $inbox->submit(4, (string) $index), range(1, 51));

        $first = $inbox->list('');
        $this->assertTrue($first['more']);
        $this->assertSame(array_slice(array_reverse($ids), 0, 50), array_column($first['items'], 'id'));
        $next = $inbox->list($first['items'][49]['id']);
        $this->assertFalse($next['more']);
        $this->assertSame([$ids[0]], array_column($next['items'], 'id'));

        Inbox::deleteProject($db, '1');
        $this->assertSame(['enabled' => false, 'revision' => 0, 'items' => [], 'more' => false], $inbox->list(''));
        $this->assertTrue($other->list('')['enabled']);
        $this->assertSame([$otherId], array_column($other->list('')['items'], 'id'));
    }

    #[DataProvider('invalidFeedback')]
    public function test_invalid_feedback_is_rejected(int $rating, string $comment): void
    {
        $inbox = new Inbox($this->database(), '1');
        $inbox->updateSettings(true, 0);
        $this->assertError(Exception::GENERAL_ARGUMENT_INVALID, fn () => $inbox->submit($rating, $comment));
    }

    public static function invalidFeedback(): array
    {
        return [
            'zero rating' => [0, ''],
            'high rating' => [6, ''],
            'long comment' => [4, str_repeat('ع', 1001)],
            'invalid UTF-8' => [4, "\xc3"],
            'NUL byte' => [4, "\0"],
        ];
    }

    private function assertError(string $type, callable $action): void
    {
        try {
            $action();
            $this->fail("Expected error {$type}.");
        } catch (Exception $exception) {
            $this->assertSame($type, $exception->getType());
        }
    }

    private function database(): Database
    {
        $rows = [];
        $sequence = 0;
        $db = $this->createStub(Database::class);
        $db->method('getAuthorization')->willReturn(new Authorization());
        $db->method('withTransaction')->willReturnCallback(static fn (callable $operation) => $operation());
        $db->method('createCollection')->willReturnCallback(static function (Collection $collection) use (&$rows): Collection {
            $rows[$collection->getId()] = [];

            return $collection;
        });
        $db->method('getDocument')->willReturnCallback(static function (string $collection, string $id) use (&$rows): Document {
            if (! isset($rows[$collection])) {
                throw new NotFound();
            }

            return $rows[$collection][$id] ?? new Document();
        });
        $db->method('createDocument')->willReturnCallback(static function (string $collection, Document $row) use (&$rows, &$sequence): Document {
            if (! isset($rows[$collection])) {
                throw new NotFound();
            }
            $row->setAttributes([
                '$createdAt' => '2026-12-19T11:00:00.000+00:00',
                '$updatedAt' => '2026-12-19T11:00:00.000+00:00',
                '$sequence' => (string) ++$sequence,
            ]);
            $rows[$collection][$row->getId()] = $row;

            return $row;
        });
        $db->method('updateDocument')->willReturnCallback(static function (string $collection, string $id, Document $changes) use (&$rows): Document {
            return $rows[$collection][$id]->setAttributes($changes->getArrayCopy());
        });
        $db->method('deleteDocument')->willReturnCallback(static function (string $collection, string $id) use (&$rows): bool {
            unset($rows[$collection][$id]);

            return true;
        });
        $db->method('find')->willReturnCallback(static function (string $collection, array $queries) use (&$rows): array {
            if (! isset($rows[$collection])) {
                throw new NotFound();
            }

            $items = array_values($rows[$collection]);
            foreach ($queries as $query) {
                $items = match ($query->getMethod()) {
                    Method::Equal => array_values(array_filter($items, fn (Document $row): bool => $row->getAttribute('project') === $query->getValue())),
                    Method::OrderDesc => array_reverse($items),
                    Method::CursorAfter => array_values(array_filter($items, fn (Document $row): bool => (int) $row->getSequence() < (int) $query->getValue()->getSequence())),
                    default => $items,
                };
            }

            $limit = $queries[2]->getValue();

            return array_slice($items, 0, $limit);
        });
        $db->method('deleteDocuments')->willReturnCallback(static function (string $collection, array $queries) use (&$rows): int {
            if (! isset($rows[$collection])) {
                throw new NotFound();
            }
            $count = count($rows[$collection]);
            $rows[$collection] = array_filter($rows[$collection], static fn (Document $row): bool => $row->getAttribute('project') !== $queries[0]->getValue());

            return $count - count($rows[$collection]);
        });

        return $db;
    }
}
