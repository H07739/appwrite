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

    public function list(bool $includeSequence = false): array
    {
        return $this->db->getAuthorization()->skip(function () use ($includeSequence) {
            if (! self::exists($this->db)) {
                return [];
            }

            $items = [];
            $queries = [Query::equal('project', [$this->project]), Query::orderAsc('$sequence'), Query::limit(50)];
            $page = $this->db->find(self::COLLECTION, $queries);
            while ($page !== []) {
                foreach ($page as $document) {
                    $items[] = $this->present($document, $includeSequence);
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

            return $this->present($document, $includeSequence);
        });
    }

    /** Serialize counter updates for the current generation of an endpoint. */
    public function withCurrentEndpoint(string $endpointId, string $sequence, callable $callback): void
    {
        $this->db->getAuthorization()->skip(fn () => $this->db->withTransaction(function () use ($endpointId, $sequence, $callback) {
            $document = $this->db->getDocument(self::COLLECTION, $this->id($endpointId), forUpdate: true);
            if (! $document->isEmpty() && (string) $document->getSequence() === $sequence) {
                $callback();
            }
        }));
    }

    public function save(string $endpointId, string $name, string $configuration, bool $createOnly, string $parentId = ''): array
    {
        return $this->db->getAuthorization()->skip(function () use ($endpointId, $name, $configuration, $createOnly, $parentId) {
            $this->prepare();

            try {
                return $this->db->withTransaction(function () use ($endpointId, $name, $configuration, $createOnly, $parentId) {
                    $id = $this->id($endpointId);
                    $current = $this->db->getDocument(self::COLLECTION, $id, forUpdate: true);
                    if ($createOnly && ! $current->isEmpty()) {
                        throw new Duplicate;
                    }

                    $stored = json_decode($configuration, flags: JSON_THROW_ON_ERROR);
                    if (! $current->isEmpty()) {
                        $previous = $this->present($current, true);
                        if ($parentId !== '' && $parentId !== ($previous['parentId'] ?? '')) {
                            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'The parent service cannot change after creation.');
                        }
                        $stored->parentId = $previous['parentId'] ?? null;
                        $stored->parentSequence = $previous['parentSequence'];
                    } elseif ($parentId !== '') {
                        $parent = $this->db->getDocument(self::COLLECTION, $this->id($parentId), forUpdate: true);
                        if ($parentId === $endpointId || $parent->isEmpty() || isset($this->present($parent)['parentId'])) {
                            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Choose an existing main service as the parent.');
                        }
                        $stored->parentId = $parentId;
                        $stored->parentSequence = (string) $parent->getSequence();
                    }
                    $data = new Document([
                        '$id' => $id, 'project' => $this->project, 'endpointId' => $endpointId, 'name' => $name,
                        'configuration' => json_encode($stored, JSON_THROW_ON_ERROR),
                    ]);
                    $document = $current->isEmpty()
                        ? $this->db->createDocument(self::COLLECTION, $data)
                        : $this->db->updateDocument(self::COLLECTION, $id, $data);

                    return $this->present($document);
                });
            } catch (Duplicate) {
                throw new Exception(Exception::DOCUMENT_ALREADY_EXISTS, 'An endpoint already uses this ID.');
            }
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
                        $sequence = (string) $document->getSequence();
                        $endpoint = $this->present($document);
                        if (! isset($endpoint['parentId'])) {
                            foreach ($this->list(true) as $candidate) {
                                if ($candidate['parentSequence'] === $sequence) {
                                    throw new Exception(Exception::GENERAL_RESOURCE_LOCKED, 'Delete this service’s operations before deleting the service.');
                                }
                            }
                            VariableStore::deleteFor($this->db, $this->project, $sequence);
                        }
                        MetricsStore::deleteFor($this->db, $this->project, $sequence);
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
            VariableStore::deleteFor($db, $project);
            MetricsStore::deleteFor($db, $project);
        });
    }

    private function present(Document $document, bool $includeSequence = false): array
    {
        $configuration = json_decode($document->getAttribute('configuration'), flags: JSON_THROW_ON_ERROR);
        $parentId = $configuration->parentId ?? null;
        $parentSequence = $configuration->parentSequence ?? null;
        unset($configuration->parentId, $configuration->parentSequence);

        return [
            'id' => $document->getAttribute('endpointId'),
            'name' => $document->getAttribute('name'),
            'configuration' => $configuration,
            ...($parentId === null ? [] : ['parentId' => $parentId]),
            ...($includeSequence ? [
                'sequence' => (string) $document->getSequence(),
                'parentSequence' => $parentSequence,
            ] : []),
        ];
    }
}
