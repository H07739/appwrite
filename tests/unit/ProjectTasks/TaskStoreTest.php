<?php

declare(strict_types=1);

namespace Tests\Unit\ProjectTasks;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\ProjectTasks\TaskStore;
use PHPUnit\Framework\TestCase;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Query;
use Utopia\Database\Validator\Authorization;

final class TaskStoreTest extends TestCase
{
    public function test_task_board_stores_actor_and_rejects_stale_revisions(): void
    {
        $store = new TaskStore($this->database(), '1');
        $task = $store->create(' Prepare launch ', 'Description', 'todo', 'high', '2028-02-29', 'Owner');

        $this->assertSame('Prepare launch', $task['title']);
        $this->assertSame('2028-02-29', $task['dueDate']);
        $this->assertSame(1, $task['revision']);
        $this->assertSame('Owner', $task['createdBy']);
        $this->assertSame('Owner', $task['updatedBy']);
        $this->assertSame('2026-12-19T09:00:00.000+00:00', $task['createdAt']);

        $updated = $store->update($task['id'], 1, 'Launch', '', 'doing', 'normal', '', 'Admin');
        $this->assertSame(2, $updated['revision']);
        $this->assertSame('doing', $updated['status']);
        $this->assertSame('', $updated['dueDate']);
        $this->assertSame('Owner', $updated['createdBy']);
        $this->assertSame('Admin', $updated['updatedBy']);

        foreach ([
            fn () => $store->update($task['id'], 1, 'Stale', '', 'done', 'low', '', 'Owner'),
            fn () => $store->delete($task['id'], 1),
        ] as $operation) {
            try {
                $operation();
                $this->fail('A stale revision must not modify the task.');
            } catch (Exception $exception) {
                $this->assertSame(Exception::DOCUMENT_UPDATE_CONFLICT, $exception->getType());
            }
        }
        $this->assertSame([$updated], $store->list());

        $store->delete($task['id'], 2);
        $this->assertSame([], $store->list());
    }

    public function test_task_board_isolates_projects_and_deletion_cleans_only_its_project(): void
    {
        $db = $this->database();
        $first = new TaskStore($db, '1');
        $second = new TaskStore($db, '2');
        $a = $first->create('A', '', 'todo', 'high', '', 'First Owner');
        $b = $second->create('B', '', 'todo', 'low', '', 'Second Owner');

        foreach ([
            fn () => $second->update($a['id'], 1, 'Moved', '', 'done', 'normal', '', 'Other Owner'),
            fn () => $second->delete($a['id'], 1),
        ] as $operation) {
            try {
                $operation();
                $this->fail('A different project cannot access the task.');
            } catch (Exception $exception) {
                $this->assertSame(Exception::DOCUMENT_NOT_FOUND, $exception->getType());
            }
        }
        TaskStore::deleteProject($db, '1');
        $this->assertSame([], $first->list());
        $this->assertSame([$b], $second->list());
    }

    public function test_task_board_rejects_an_invalid_calendar_date(): void
    {
        $this->expectException(Exception::class);
        $this->expectExceptionMessage('Enter a due date in YYYY-MM-DD format or leave it empty.');

        (new TaskStore($this->database(), '1'))->create('A', '', 'todo', 'low', '2027-02-29', 'Owner');
    }

    private function database(): Database
    {
        $rows = [];
        $db = $this->createStub(Database::class);
        $db->method('getAuthorization')->willReturn(new Authorization());
        $db->method('withTransaction')->willReturnCallback(static fn (callable $change) => $change());
        $db->method('getDocument')->willReturnCallback(function (string $_collection, string $id, array $_queries = [], bool $forUpdate = false) use (&$rows): Document {
            $this->assertTrue($forUpdate);

            return $rows[$id] ?? new Document();
        });
        $db->method('createDocument')->willReturnCallback(static function (string $_collection, Document $task) use (&$rows): Document {
            $task->setAttribute('$createdAt', '2026-12-19T09:00:00.000+00:00');
            $task->setAttribute('$updatedAt', '2026-12-19T09:00:00.000+00:00');
            $rows[$task->getId()] = $task;

            return $task;
        });
        $db->method('updateDocument')->willReturnCallback(static function (string $_collection, string $id, Document $changes) use (&$rows): Document {
            return $rows[$id]->setAttributes($changes->getArrayCopy());
        });
        $db->method('deleteDocument')->willReturnCallback(static function (string $_collection, string $id) use (&$rows): bool {
            unset($rows[$id]);

            return true;
        });
        $belongsTo = static fn (Document $document, Query $query): bool => $document->getAttribute($query->getAttribute()) === $query->getValues()[0];
        $db->method('find')->willReturnCallback(static function (string $_collection, array $queries) use (&$rows, $belongsTo): array {
            return array_values(array_filter($rows, static fn (Document $row) => $belongsTo($row, $queries[0])));
        });
        $db->method('deleteDocuments')->willReturnCallback(static function (string $_collection, array $queries) use (&$rows, $belongsTo): int {
            $before = count($rows);
            $rows = array_filter($rows, static fn (Document $row) => ! $belongsTo($row, $queries[0]));

            return $before - count($rows);
        });

        return $db;
    }
}
