<?php

namespace Appwrite\Platform\Modules\Chats;

use Appwrite\Extend\Exception;
use Utopia\Database\Attribute;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\Duplicate;
use Utopia\Database\Exception\NotFound;

final class Settings
{
    private const COLLECTION = 'projectChatSettings';

    public function __construct(private Database $db, private string $project)
    {
    }

    public function get(): array
    {
        return $this->db->getAuthorization()->skip(function (): array {
            try {
                $row = $this->db->getDocument(self::COLLECTION, $this->project);
            } catch (NotFound) {
                $row = new Document();
            }

            return [
                'enabled' => (bool) $row->getAttribute('enabled', false),
                'revision' => (int) $row->getAttribute('revision', 0),
            ];
        });
    }

    public function save(bool $enabled, int $revision): array
    {
        return $this->db->getAuthorization()->skip(function () use ($enabled, $revision): array {
            $fields = ['enabled' => $enabled, 'revision' => $revision + 1];
            $save = fn () => $this->db->withTransaction(function () use ($fields, $revision): void {
                $row = $this->db->getDocument(self::COLLECTION, $this->project, forUpdate: true);
                if ((int) $row->getAttribute('revision', 0) !== $revision) {
                    throw new Exception(Exception::DOCUMENT_UPDATE_CONFLICT, 'Chat settings changed. Refresh and retry.');
                }
                if ($row->isEmpty()) {
                    $this->db->createDocument(self::COLLECTION, new Document(['$id' => $this->project, ...$fields]));
                } else {
                    $this->db->updateDocument(self::COLLECTION, $this->project, new Document($fields));
                }
            });

            try {
                try {
                    $save();
                } catch (NotFound) {
                    try {
                        $this->db->createCollection(Collection::create(
                            id: self::COLLECTION,
                            attributes: [
                                Attribute::boolean(key: 'enabled', required: true),
                                Attribute::bigInteger(key: 'revision', required: true, signed: false),
                            ],
                        ));
                    } catch (Duplicate) {
                        // Another project initialized the collection.
                    }
                    $save();
                }
            } catch (Duplicate) {
                throw new Exception(Exception::DOCUMENT_UPDATE_CONFLICT, 'Chat settings changed. Refresh and retry.');
            }

            return $fields;
        });
    }

    public static function deleteProject(Database $db, string $project): void
    {
        $db->getAuthorization()->skip(function () use ($db, $project): void {
            try {
                $db->deleteDocument(self::COLLECTION, $project);
            } catch (NotFound) {
                // Chat was never enabled.
            }
        });
    }
}
