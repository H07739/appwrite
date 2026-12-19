<?php

namespace Appwrite\Platform\Modules\ProjectTasks;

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

final class TaskStore
{
    private const COLLECTION = 'projectTasks';
    public const STATUSES = ['todo', 'doing', 'done'];
    public const PRIORITIES = ['low', 'normal', 'high'];

    public function __construct(private Database $db, private string $project)
    {
    }

    public function list(): array
    {
        return $this->db->getAuthorization()->skip(function (): array {
            $queries = [
                Query::equal('project', [$this->project]),
                Query::orderAsc('$sequence'),
                Query::limit(50),
            ];
            try {
                $page = $this->db->find(self::COLLECTION, $queries);
            } catch (NotFound) {
                return [];
            }

            $tasks = [];
            while ($page !== []) {
                foreach ($page as $document) {
                    $tasks[] = self::present($document);
                }
                $page = count($page) === 50
                    ? $this->db->find(self::COLLECTION, [...$queries, Query::cursorAfter($page[49])])
                    : [];
            }

            return $tasks;
        });
    }

    public function create(string $title, string $description, string $status, string $priority, string $dueDate, string $actor): array
    {
        $changes = self::fields($title, $description, $status, $priority, $dueDate);
        return $this->db->getAuthorization()->skip(function () use ($changes, $actor): array {
            $document = new Document([
                '$id' => Id::unique(),
                'project' => $this->project,
                ...$changes,
                'revision' => 1,
                'createdBy' => $actor,
                'updatedBy' => $actor,
            ]);
            try {
                $saved = $this->db->createDocument(self::COLLECTION, $document);
            } catch (NotFound) {
                $this->prepare();
                $saved = $this->db->createDocument(self::COLLECTION, $document);
            }

            return self::present($saved);
        });
    }

    public function update(string $id, int $revision, string $title, string $description, string $status, string $priority, string $dueDate, string $actor): array
    {
        $changes = self::fields($title, $description, $status, $priority, $dueDate);
        return $this->db->getAuthorization()->skip(fn () => $this->db->withTransaction(function () use ($id, $revision, $changes, $actor): array {
            $this->requireRevision($id, $revision);
            $saved = $this->db->updateDocument(self::COLLECTION, $id, new Document([
                ...$changes,
                'revision' => $revision + 1,
                'updatedBy' => $actor,
            ]));

            return self::present($saved);
        }));
    }

    public function delete(string $id, int $revision): void
    {
        $this->db->getAuthorization()->skip(fn () => $this->db->withTransaction(function () use ($id, $revision): void {
            $this->requireRevision($id, $revision);
            $this->db->deleteDocument(self::COLLECTION, $id);
        }));
    }

    public static function deleteProject(Database $db, string $project): void
    {
        $db->getAuthorization()->skip(function () use ($db, $project): void {
            try {
                $db->deleteDocuments(self::COLLECTION, [Query::equal('project', [$project])]);
            } catch (NotFound) {
                // No task has been created yet.
            }
        });
    }

    private function requireRevision(string $id, int $revision): void
    {
        try {
            $row = $this->db->getDocument(self::COLLECTION, $id, forUpdate: true);
        } catch (NotFound) {
            $row = new Document();
        }
        if ($row->isEmpty() || (string) $row->getAttribute('project') !== $this->project) {
            throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'Project task not found.');
        }
        if ((int) $row->getAttribute('revision') !== $revision) {
            throw new Exception(Exception::DOCUMENT_UPDATE_CONFLICT, 'The task changed. Refresh the board and try again.');
        }
    }

    private static function fields(string $title, string $description, string $status, string $priority, string $dueDate): array
    {
        $title = trim($title);
        if ($title === '' || mb_strlen($title) > 128 || mb_strlen($description) > 2000) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a task title of up to 128 characters and a description of up to 2000 characters.');
        }
        if (! in_array($status, self::STATUSES, true) || ! in_array($priority, self::PRIORITIES, true)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Select a valid task status and priority.');
        }
        if ($dueDate !== '') {
            $parts = explode('-', $dueDate);
            if (count($parts) !== 3 || strlen($parts[0]) !== 4 || strlen($parts[1]) !== 2 || strlen($parts[2]) !== 2
                || ! ctype_digit($parts[0]) || ! ctype_digit($parts[1]) || ! ctype_digit($parts[2])
                || ! checkdate((int) $parts[1], (int) $parts[2], (int) $parts[0])) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a due date in YYYY-MM-DD format or leave it empty.');
            }
        }

        return ['title' => $title, 'description' => $description, 'status' => $status, 'priority' => $priority, 'dueDate' => $dueDate];
    }

    private function prepare(): void
    {
        try {
            $this->db->createCollection(Collection::create(
                id: self::COLLECTION,
                attributes: [
                    Attribute::string(key: 'project', size: 36, required: true),
                    Attribute::string(key: 'title', size: 128, required: true),
                    Attribute::string(key: 'description', size: 2000),
                    Attribute::string(key: 'status', size: 5, required: true),
                    Attribute::string(key: 'priority', size: 6, required: true),
                    Attribute::string(key: 'dueDate', size: 10),
                    Attribute::bigInteger(key: 'revision', required: true, signed: false),
                    Attribute::string(key: 'createdBy', size: 128, required: true),
                    Attribute::string(key: 'updatedBy', size: 128, required: true),
                ],
                indexes: [Index::key(key: 'project_tasks_project', attributes: ['project'])],
            ));
        } catch (Duplicate) {
            // A concurrent request initialized the task store.
        }
    }

    private static function present(Document $row): array
    {
        return [
            'id' => $row->getId(),
            'title' => $row->getAttribute('title'),
            'description' => $row->getAttribute('description', ''),
            'status' => $row->getAttribute('status'),
            'priority' => $row->getAttribute('priority'),
            'dueDate' => $row->getAttribute('dueDate', ''),
            'revision' => (int) $row->getAttribute('revision'),
            'createdBy' => $row->getAttribute('createdBy'),
            'updatedBy' => $row->getAttribute('updatedBy'),
            'createdAt' => $row->getCreatedAt(),
            'updatedAt' => $row->getUpdatedAt(),
        ];
    }
}
