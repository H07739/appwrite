<?php

namespace Appwrite\Platform\Modules\ProjectFeedback;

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

final class Inbox
{
    public const STATUSES = ['new', 'reviewing', 'resolved'];
    public const COMMENT_LIMIT = 1000;

    private const SETTINGS = 'projectFeedbackSettings';
    private const ITEMS = 'projectFeedbackItems';
    private const PAGE_SIZE = 50;

    public function __construct(private Database $db, private string $project)
    {
    }

    public function list(string $cursor): array
    {
        return $this->db->getAuthorization()->skip(function () use ($cursor): array {
            $settings = self::presentSettings($this->settings());
            $queries = [
                Query::equal('project', [$this->project]),
                Query::orderDesc('$sequence'),
                Query::limit(self::PAGE_SIZE + 1),
            ];

            if ($cursor !== '') {
                $item = $this->item($cursor);
                if ($item->isEmpty()) {
                    throw new Exception(Exception::GENERAL_CURSOR_NOT_FOUND);
                }

                $queries[] = Query::cursorAfter($item);
            }

            try {
                $rows = $this->db->find(self::ITEMS, $queries);
            } catch (NotFound) {
                $rows = [];
            }

            return [
                ...$settings,
                'items' => array_map(self::presentItem(...), array_slice($rows, 0, self::PAGE_SIZE)),
                'more' => count($rows) > self::PAGE_SIZE,
            ];
        });
    }

    public function updateSettings(bool $enabled, int $revision): array
    {
        return $this->db->getAuthorization()->skip(function () use ($enabled, $revision): array {
            $save = fn (): Document => $this->db->withTransaction(function () use ($enabled, $revision): Document {
                $row = $this->db->getDocument(self::SETTINGS, $this->project, forUpdate: true);
                self::checkRevision($row, $revision);
                $changes = ['enabled' => $enabled, 'revision' => $revision + 1];

                if ($row->isEmpty()) {
                    return $this->db->createDocument(self::SETTINGS, new Document([
                        '$id' => $this->project,
                        'project' => $this->project,
                        ...$changes,
                    ]));
                }

                return $this->db->updateDocument(self::SETTINGS, $this->project, new Document($changes));
            });

            try {
                try {
                    $saved = $save();
                } catch (NotFound) {
                    $this->prepareSettings();
                    $saved = $save();
                }
            } catch (Duplicate) {
                throw new Exception(Exception::DOCUMENT_UPDATE_CONFLICT, 'Feedback settings changed. Refresh the inbox and try again.');
            }

            return self::presentSettings($saved);
        });
    }

    public function submit(int $rating, string $comment): string
    {
        if ($rating < 1 || $rating > 5 || ! mb_check_encoding($comment, 'UTF-8')
            || mb_strlen($comment, 'UTF-8') > self::COMMENT_LIMIT || str_contains($comment, "\0")) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a rating from 1 to 5 and a comment of at most 1000 characters.');
        }

        return $this->db->getAuthorization()->skip(function () use ($rating, $comment): string {
            $item = new Document([
                '$id' => Id::unique(),
                'project' => $this->project,
                'rating' => $rating,
                'comment' => $comment,
                'status' => 'new',
                'revision' => 1,
            ]);
            $save = fn (): Document => $this->db->withTransaction(function () use ($item): Document {
                // Lock settings so opting out cannot race a new submission.
                if (! $this->settings(forUpdate: true)->getAttribute('enabled', false)) {
                    throw new Exception(Exception::GENERAL_SERVICE_DISABLED, 'Feedback is disabled for this project.');
                }

                return $this->db->createDocument(self::ITEMS, $item);
            });
            try {
                return $save()->getId();
            } catch (NotFound) {
                $this->prepareItems();

                return $save()->getId();
            }
        });
    }

    public function update(string $id, string $status, int $revision): array
    {
        if (! in_array($status, self::STATUSES, true)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Select a valid feedback status.');
        }

        return $this->db->getAuthorization()->skip(fn () => $this->db->withTransaction(function () use ($id, $status, $revision): array {
            $this->requireRevision($id, $revision);
            $saved = $this->db->updateDocument(self::ITEMS, $id, new Document([
                'status' => $status,
                'revision' => $revision + 1,
            ]));

            return self::presentItem($saved);
        }));
    }

    public function delete(string $id, int $revision): void
    {
        $this->db->getAuthorization()->skip(fn () => $this->db->withTransaction(function () use ($id, $revision): void {
            $this->requireRevision($id, $revision);
            $this->db->deleteDocument(self::ITEMS, $id);
        }));
    }

    public static function deleteProject(Database $db, string $project): void
    {
        $db->getAuthorization()->skip(function () use ($db, $project): void {
            foreach ([self::SETTINGS, self::ITEMS] as $collection) {
                try {
                    $db->deleteDocuments($collection, [Query::equal('project', [$project])]);
                } catch (NotFound) {
                    // This collection has not yet been initialized.
                }
            }
        });
    }

    private function settings(bool $forUpdate = false): Document
    {
        try {
            return $this->db->getDocument(self::SETTINGS, $this->project, forUpdate: $forUpdate);
        } catch (NotFound) {
            return new Document();
        }
    }

    private function item(string $id, bool $forUpdate = false): Document
    {
        try {
            $item = $this->db->getDocument(self::ITEMS, $id, forUpdate: $forUpdate);

            return $item->getAttribute('project') === $this->project ? $item : new Document();
        } catch (NotFound) {
            return new Document();
        }
    }

    private function requireRevision(string $id, int $revision): void
    {
        $row = $this->item($id, forUpdate: true);
        if ($row->isEmpty()) {
            throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'Feedback item not found.');
        }
        self::checkRevision($row, $revision);
    }

    private static function checkRevision(Document $row, int $revision): void
    {
        if ((int) $row->getAttribute('revision', 0) !== $revision) {
            throw new Exception(Exception::DOCUMENT_UPDATE_CONFLICT, 'Feedback changed. Refresh the inbox and try again.');
        }
    }

    private function prepareSettings(): void
    {
        $this->prepare(Collection::create(
            id: self::SETTINGS,
            attributes: [
                Attribute::string(key: 'project', size: 36, required: true),
                Attribute::boolean(key: 'enabled', required: true),
                Attribute::bigInteger(key: 'revision', required: true, signed: false),
            ],
            indexes: [Index::key(key: 'project_feedback_settings_project', attributes: ['project'])],
        ));
    }

    private function prepareItems(): void
    {
        $this->prepare(Collection::create(
            id: self::ITEMS,
            attributes: [
                Attribute::string(key: 'project', size: 36, required: true),
                Attribute::integer(key: 'rating', required: true, signed: false),
                Attribute::string(key: 'comment', size: self::COMMENT_LIMIT),
                Attribute::string(key: 'status', size: 9, required: true),
                Attribute::bigInteger(key: 'revision', required: true, signed: false),
            ],
            indexes: [Index::key(key: 'project_feedback_items_project', attributes: ['project'])],
        ));
    }

    private function prepare(Collection $collection): void
    {
        try {
            $this->db->createCollection($collection);
        } catch (Duplicate) {
            // Another request initialized the collection.
        }
    }

    private static function presentSettings(Document $row): array
    {
        return [
            'enabled' => (bool) $row->getAttribute('enabled', false),
            'revision' => (int) $row->getAttribute('revision', 0),
        ];
    }

    private static function presentItem(Document $row): array
    {
        return [
            'id' => $row->getId(),
            'rating' => (int) $row->getAttribute('rating'),
            'comment' => (string) $row->getAttribute('comment', ''),
            'status' => $row->getAttribute('status'),
            'createdAt' => $row->getCreatedAt(),
            'updatedAt' => $row->getUpdatedAt(),
            'revision' => (int) $row->getAttribute('revision'),
        ];
    }
}
