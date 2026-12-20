<?php

namespace Appwrite\Platform\Modules\RemoteConfig;

use Appwrite\Extend\Exception;
use JsonException;
use stdClass;
use Utopia\Database\Attribute;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\Duplicate;
use Utopia\Database\Exception\NotFound;
use Utopia\Database\Index;
use Utopia\Database\Query;

final class EntryStore
{
    public const TYPES = ['string', 'boolean', 'number', 'json'];
    public const MAX_BYTES = 4096;

    private const COLLECTION = 'remoteConfigEntries';
    private const MAX_JSON_DEPTH = 32;
    private const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

    public function __construct(private Database $db, private string $project)
    {
    }

    public function list(): array
    {
        return $this->db->getAuthorization()->skip(function (): array {
            $entries = [];
            foreach ($this->entries() as $document) {
                $entries[] = self::present($document);
            }

            return $entries;
        });
    }

    public function values(array $roles = ['users']): stdClass
    {
        return $this->db->getAuthorization()->skip(function () use ($roles): stdClass {
            $values = new stdClass();
            foreach ($this->entries(enabledOnly: true) as $document) {
                if (!Audience::allows($document, $roles)) {
                    continue;
                }
                $values->{$document->getAttribute('key')} = self::decode(
                    $document->getAttribute('type'),
                    $document->getAttribute('value', ''),
                );
            }

            return $values;
        });
    }

    /** @return iterable<Document> */
    private function entries(bool $enabledOnly = false): iterable
    {
        $queries = [
            Query::equal('project', [$this->project]),
            Query::equal('deleted', [false]),
            Query::orderAsc('$sequence'),
            Query::limit(50),
        ];
        if ($enabledOnly) {
            $queries[] = Query::equal('enabled', [true]);
        }
        try {
            $page = $this->db->find(self::COLLECTION, $queries);
        } catch (NotFound) {
            return;
        }

        while ($page !== []) {
            yield from $page;
            $page = count($page) === 50
                ? $this->db->find(self::COLLECTION, [...$queries, Query::cursorAfter($page[49])])
                : [];
        }
    }

    public function create(string $key, string $type, string $value, bool $enabled, ?string $audience = null, array $audienceIds = []): array
    {
        $id = $this->id($key);
        self::decode($type, $value);
        $permissions = Audience::permissions($audience ?? 'signed-in', $audienceIds);

        return $this->db->getAuthorization()->skip(function () use ($id, $key, $type, $value, $enabled, $permissions): array {
            $fields = [
                'type' => $type,
                'value' => $value,
                'enabled' => $enabled,
                '$permissions' => $permissions,
                'deleted' => false,
            ];
            $save = fn (): Document => $this->db->withTransaction(function () use ($id, $key, $fields): Document {
                $current = $this->db->getDocument(self::COLLECTION, $id, forUpdate: true);
                if ($current->isEmpty()) {
                    return $this->db->createDocument(self::COLLECTION, new Document([
                        '$id' => $id, 'project' => $this->project, 'key' => $key, 'revision' => 1, ...$fields,
                    ]));
                }
                if ((string) $current->getAttribute('project') !== $this->project
                    || $current->getAttribute('key') !== $key || ! $current->getAttribute('deleted')) {
                    throw new Exception(Exception::DOCUMENT_ALREADY_EXISTS, 'A Remote Config entry already uses this key.');
                }

                return $this->db->updateDocument(self::COLLECTION, $id, new Document([
                    ...$fields,
                    'revision' => (int) $current->getAttribute('revision') + 1,
                ]));
            });
            try {
                try {
                    $saved = $save();
                } catch (NotFound) {
                    $this->prepare();
                    $saved = $save();
                }
            } catch (Duplicate) {
                throw new Exception(Exception::DOCUMENT_ALREADY_EXISTS, 'A Remote Config entry already uses this key.');
            }

            return self::present($saved);
        });
    }

    public function update(string $key, int $revision, string $type, string $value, bool $enabled, ?string $audience = null, array $audienceIds = []): array
    {
        $id = $this->id($key);
        self::decode($type, $value);
        $permissions = $audience === null && $audienceIds === []
            ? []
            : ['$permissions' => Audience::permissions($audience ?? 'signed-in', $audienceIds)];

        return $this->db->getAuthorization()->skip(fn () => $this->db->withTransaction(function () use ($id, $key, $revision, $type, $value, $enabled, $permissions): array {
            $this->requireRevision($id, $key, $revision);
            $saved = $this->db->updateDocument(self::COLLECTION, $id, new Document([
                'type' => $type,
                'value' => $value,
                'enabled' => $enabled,
                ...$permissions,
                'revision' => $revision + 1,
            ]));

            return self::present($saved);
        }));
    }

    public function delete(string $key, int $revision): void
    {
        $id = $this->id($key);
        $this->db->getAuthorization()->skip(fn () => $this->db->withTransaction(function () use ($id, $key, $revision): void {
            $this->requireRevision($id, $key, $revision);
            // Retain the revision so a stale editor cannot mutate a later entry with the same key.
            $this->db->updateDocument(self::COLLECTION, $id, new Document([
                'value' => '',
                'enabled' => false,
                'deleted' => true,
                'revision' => $revision + 1,
            ]));
        }));
    }

    public static function deleteProject(Database $db, string $project): void
    {
        $db->getAuthorization()->skip(function () use ($db, $project): void {
            try {
                $db->deleteDocuments(self::COLLECTION, [Query::equal('project', [$project])]);
            } catch (NotFound) {
                // No Remote Config entries have been created yet.
            }
        });
    }

    private function requireRevision(string $id, string $key, int $revision): void
    {
        try {
            $row = $this->db->getDocument(self::COLLECTION, $id, forUpdate: true);
        } catch (NotFound) {
            $row = new Document();
        }
        if ($row->isEmpty() || $row->getAttribute('deleted') || (string) $row->getAttribute('project') !== $this->project
            || $row->getAttribute('key') !== $key) {
            throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'Remote Config entry not found.');
        }
        if ((int) $row->getAttribute('revision') !== $revision) {
            throw new Exception(Exception::DOCUMENT_UPDATE_CONFLICT, 'The entry changed. Refresh the list and try again.');
        }
    }

    private function id(string $key): string
    {
        if ($key === '' || strlen($key) > 64 || ! str_contains(self::LETTERS, $key[0])
            || strspn($key, self::LETTERS.'0123456789_') !== strlen($key)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Use a key starting with a letter and containing up to 64 letters, numbers, or underscores.');
        }

        return substr(hash('sha256', $this->project.':'.$key), 0, 32);
    }

    private static function decode(string $type, string $value): mixed
    {
        if (strlen($value) > self::MAX_BYTES || ! mb_check_encoding($value, 'UTF-8')) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a valid UTF-8 value of at most 4096 bytes.');
        }
        if ($type === 'string') {
            return $value;
        }
        if ($type === 'boolean' && ($value === 'true' || $value === 'false')) {
            return $value === 'true';
        }
        if ($type === 'json' || $type === 'number') {
            try {
                $decoded = json_decode($value, depth: self::MAX_JSON_DEPTH, flags: JSON_THROW_ON_ERROR);
                // Reject numbers outside the finite JSON range, including nested values.
                json_encode($decoded, JSON_THROW_ON_ERROR);
                if ($type === 'json' || is_int($decoded) || is_float($decoded)) {
                    return $decoded;
                }
            } catch (JsonException) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter valid JSON up to 32 levels deep and use finite numbers.');
            }
        }

        throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a value matching the selected Remote Config type.');
    }

    private function prepare(): void
    {
        try {
            $this->db->createCollection(Collection::create(
                id: self::COLLECTION,
                attributes: [
                    Attribute::string(key: 'project', size: 36, required: true),
                    Attribute::string(key: 'key', size: 64, required: true),
                    Attribute::string(key: 'type', size: 7, required: true),
                    Attribute::string(key: 'value', size: self::MAX_BYTES),
                    Attribute::boolean(key: 'enabled', required: true),
                    Attribute::boolean(key: 'deleted', required: true),
                    Attribute::bigInteger(key: 'revision', required: true, signed: false),
                ],
                indexes: [Index::key(key: 'remote_config_entries_project', attributes: ['project', 'deleted', 'enabled'])],
            ));
        } catch (Duplicate) {
            // A concurrent request initialized the entry store.
        }
    }

    private static function present(Document $row): array
    {
        return [
            'key' => $row->getAttribute('key'),
            'type' => $row->getAttribute('type'),
            'value' => $row->getAttribute('value', ''),
            'enabled' => $row->getAttribute('enabled'),
            'revision' => (int) $row->getAttribute('revision'),
            'updatedAt' => $row->getUpdatedAt(),
            ...Audience::present($row),
        ];
    }
}
