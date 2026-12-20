<?php

namespace Appwrite\Platform\Modules\RemoteConfig;

use Appwrite\Extend\Exception;
use Utopia\Database\Attribute;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\Duplicate;
use Utopia\Database\Exception\NotFound;

final class Settings
{
    public const MIN_SECONDS = 30;
    public const MAX_SECONDS = 86400;
    public const DEFAULT_SECONDS = 300;

    private const COLLECTION = 'projectAppSettings';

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
                'refreshIntervalSeconds' => (int) $row->getAttribute('refreshIntervalSeconds', self::DEFAULT_SECONDS),
                'revision' => (int) $row->getAttribute('revision', 0),
            ];
        });
    }

    public function save(int $refreshIntervalSeconds, int $revision): array
    {
        return $this->db->getAuthorization()->skip(function () use ($refreshIntervalSeconds, $revision): array {
            $fields = ['refreshIntervalSeconds' => $refreshIntervalSeconds, 'revision' => $revision + 1];
            $save = fn () => $this->db->withTransaction(function () use ($fields, $revision): void {
                $row = $this->db->getDocument(self::COLLECTION, $this->project, forUpdate: true);
                if ((int) $row->getAttribute('revision', 0) !== $revision) {
                    throw new Exception(Exception::DOCUMENT_UPDATE_CONFLICT, 'App settings changed. Refresh and retry.');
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
                                Attribute::integer(key: 'refreshIntervalSeconds', required: true, signed: false),
                                Attribute::bigInteger(key: 'revision', required: true, signed: false),
                            ],
                        ));
                    } catch (Duplicate) {
                        // Another project initialized the collection.
                    }
                    $save();
                }
            } catch (Duplicate) {
                throw new Exception(Exception::DOCUMENT_UPDATE_CONFLICT, 'App settings changed. Refresh and retry.');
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
                // The project has no saved refresh interval.
            }
        });
    }
}
