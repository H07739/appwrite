<?php

namespace Appwrite\Platform\Modules\ExternalServices;

use Appwrite\Extend\Exception;
use Utopia\Database\Attribute;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\Duplicate;
use Utopia\Database\Exception\NotFound;
use Utopia\Database\Index;
use Utopia\Database\Query;

final class EndpointStore
{
    private const COLLECTION = 'externalServiceEndpoints';

    public function __construct(private Database $db, private string $project) {}

    private function id(string $endpointId): string
    {
        return substr(hash('sha256', $this->project.':'.$endpointId), 0, 32);
    }

    private static function exists(Database $db): bool
    {
        try {
            return ! $db->getCollection(self::COLLECTION)->isEmpty();
        } catch (NotFound) {
            return false;
        }
    }

    private function prepare(): void
    {
        if (self::exists($this->db)) {
            return;
        }

        try {
            $this->db->createCollection(Collection::create(
                id: self::COLLECTION,
                attributes: [
                    Attribute::string(key: 'project', size: 36, required: true),
                    Attribute::string(key: 'endpointId', size: 36, required: true),
                    Attribute::string(key: 'name', size: 128, required: true),
                    Attribute::string(key: 'configuration', size: 32768, required: true),
                ],
                indexes: [Index::key(key: 'external_service_project', attributes: ['project'])],
            ));
        } catch (Duplicate) {
            // Another request created the shared collection.
        }
    }

    public function list(): array
    {
        return $this->db->getAuthorization()->skip(function () {
            if (! self::exists($this->db)) {
                return [];
            }

            $items = [];
            $queries = [Query::equal('project', [$this->project]), Query::orderAsc('$sequence'), Query::limit(50)];
            $page = $this->db->find(self::COLLECTION, $queries);
            while ($page !== []) {
                foreach ($page as $document) {
                    $items[] = $this->present($document);
                }
                $page = count($page) === 50
                    ? $this->db->find(self::COLLECTION, [...$queries, Query::cursorAfter($page[49])])
                    : [];
            }

            return $items;
        });
    }

    public function get(string $endpointId, bool $includeSequence = false): array
    {
        return $this->db->getAuthorization()->skip(function () use ($endpointId, $includeSequence) {
            $document = self::exists($this->db) ? $this->db->getDocument(self::COLLECTION, $this->id($endpointId)) : new Document;
            if ($document->isEmpty()) {
                throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'External service endpoint not found.');
            }

            $endpoint = $this->present($document);
            if ($includeSequence) {
                $endpoint['sequence'] = (string) $document->getSequence();
            }

            return $endpoint;
        });
    }

    /** Serialize counter updates for the current generation of an endpoint. */
    public function withCurrentEndpoint(string $endpointId, string $sequence, callable $callback): void
    {
        $this->db->withTransaction(function () use ($endpointId, $sequence, $callback) {
            $document = $this->db->getDocument(self::COLLECTION, $this->id($endpointId), forUpdate: true);
            if (! $document->isEmpty() && (string) $document->getSequence() === $sequence) {
                $callback();
            }
        });
    }

    public function save(string $endpointId, string $name, string $configuration, bool $createOnly): array
    {
        return $this->db->getAuthorization()->skip(function () use ($endpointId, $name, $configuration, $createOnly) {
            $this->prepare();

            $id = $this->id($endpointId);
            $data = new Document([
                '$id' => $id, 'project' => $this->project, 'endpointId' => $endpointId, 'name' => $name, 'configuration' => $configuration,
            ]);
            try {
                $document = $createOnly
                    ? $this->db->createDocument(self::COLLECTION, $data)
                    : $this->db->upsertDocument(self::COLLECTION, $data);
            } catch (Duplicate) {
                throw new Exception(Exception::DOCUMENT_ALREADY_EXISTS, 'An endpoint already uses this ID.');
            }

            return $this->present($document);
        });
    }

    public function delete(string $endpointId): void
    {
        $this->db->getAuthorization()->skip(function () use ($endpointId) {
            if (self::exists($this->db)) {
                $this->db->withTransaction(function () use ($endpointId) {
                    $id = $this->id($endpointId);
                    $document = $this->db->getDocument(self::COLLECTION, $id, forUpdate: true);
                    if (! $document->isEmpty()) {
                        MetricsStore::deleteFor($this->db, $this->project, (string) $document->getSequence());
                        $this->db->deleteDocument(self::COLLECTION, $id);
                    }
                });
            }
        });
    }

    public static function deleteProject(Database $db, string $project): void
    {
        $db->getAuthorization()->skip(function () use ($db, $project) {
            if (self::exists($db)) {
                $db->deleteDocuments(self::COLLECTION, [Query::equal('project', [$project])]);
            }
            MetricsStore::deleteFor($db, $project);
        });
    }

    private function present(Document $document): array
    {
        return [
            'id' => $document->getAttribute('endpointId'),
            'name' => $document->getAttribute('name'),
            'configuration' => json_decode($document->getAttribute('configuration'), flags: JSON_THROW_ON_ERROR),
        ];
    }
}
