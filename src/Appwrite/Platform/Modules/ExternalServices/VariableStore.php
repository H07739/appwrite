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

final class VariableStore
{
    private const COLLECTION = 'externalServiceVariables';

    public function __construct(private Database $db, private string $project, private string $service) {}

    private static function exists(Database $db): bool
    {
        try {
            return ! $db->getCollection(self::COLLECTION)->isEmpty();
        } catch (NotFound) {
            return false;
        }
    }

    public function prepare(): void
    {
        $this->db->getAuthorization()->skip(function () {
            if (self::exists($this->db)) {
                return;
            }

            try {
                $this->db->createCollection(Collection::create(id: self::COLLECTION, attributes: [
                    Attribute::string(key: 'project', size: 36, required: true),
                    Attribute::string(key: 'service', size: 36, required: true),
                    Attribute::string(key: 'key', size: 128, required: true),
                    Attribute::string(key: 'value', size: 8192, required: true, filters: ['encrypt']),
                    Attribute::string(key: 'grants', size: 32768, required: true),
                ], indexes: [
                    Index::key(key: 'external_variable_service', attributes: ['project', 'service']),
                ]));
            } catch (Duplicate) {
                // Another request created the collection.
            }
        });
    }

    public function list(): array
    {
        return $this->db->getAuthorization()->skip(function () {
            $items = [];
            foreach ($this->documents(['key', 'grants']) as $document) {
                $items[] = self::present($document);
            }

            return $items;
        });
    }

    public function save(string $key, ?string $value, array $grants): array
    {
        return $this->db->getAuthorization()->skip(function () use ($key, $value, $grants) {
            $id = $this->id($key);
            $current = $this->db->getDocument(self::COLLECTION, $id, forUpdate: true);
            if ($current->isEmpty() && ($value === null || $value === '')) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a value for the new variable.');
            }

            $encoded = json_encode($grants, JSON_THROW_ON_ERROR);
            if (strlen($encoded) > 32768) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'The variable has too many access entries.');
            }

            $updates = new Document(['grants' => $encoded]);
            if ($value !== null && $value !== '') {
                $updates->setAttribute('value', $value);
            }

            $document = $current->isEmpty()
                ? $this->db->createDocument(self::COLLECTION, $updates
                    ->setAttribute('$id', $id)
                    ->setAttribute('project', $this->project)
                    ->setAttribute('service', $this->service)
                    ->setAttribute('key', $key))
                : $this->db->updateDocument(self::COLLECTION, $id, $updates);

            return self::present($document);
        });
    }

    public function delete(string $key): void
    {
        $this->db->getAuthorization()->skip(function () use ($key) {
            if (self::exists($this->db)) {
                $this->db->deleteDocument(self::COLLECTION, $this->id($key));
            }
        });
    }

    public static function deleteFor(Database $db, string $project, ?string $service = null): void
    {
        $db->getAuthorization()->skip(function () use ($db, $project, $service) {
            if (self::exists($db)) {
                $queries = [Query::equal('project', [$project])];
                if ($service !== null) {
                    $queries[] = Query::equal('service', [$service]);
                }
                $db->deleteDocuments(self::COLLECTION, $queries);
            }
        });
    }

    /** @param array<string, string> $providerSequences Function IDs mapped to their current sequence. */
    public function forProviders(string $endpointSequence, string $environment, array $providerSequences): array
    {
        return $this->db->getAuthorization()->skip(function () use ($endpointSequence, $environment, $providerSequences) {
            $variables = [];
            foreach ($this->documents(['key', 'grants', 'value']) as $document) {
                foreach (self::grants($document) as $grant) {
                    $functionId = $grant['functionId'];
                    if ($grant['endpointSequence'] !== $endpointSequence || $grant['environment'] !== $environment
                        || ($providerSequences[$functionId] ?? null) !== $grant['functionSequence']) {
                        continue;
                    }
                    $secret = $document->getAttribute('value');
                    if (! is_string($secret)) {
                        throw new Exception(Exception::GENERAL_SERVER_ERROR, 'Could not read a service variable.');
                    }
                    $variables[$functionId][$document->getAttribute('key')] = $secret;
                }
            }

            return $variables;
        });
    }

    /** @return \Generator<Document> */
    private function documents(array $select): \Generator
    {
        if (! self::exists($this->db)) {
            return;
        }

        $queries = [
            Query::equal('project', [$this->project]),
            Query::equal('service', [$this->service]),
            Query::orderAsc('$sequence'),
            Query::limit(50),
            Query::select($select),
        ];
        $page = $this->db->find(self::COLLECTION, $queries);
        while ($page !== []) {
            yield from $page;
            $page = count($page) === 50
                ? $this->db->find(self::COLLECTION, [...$queries, Query::cursorAfter($page[49])])
                : [];
        }
    }

    private function id(string $key): string
    {
        return substr(hash('sha256', $this->project.':'.$this->service.':'.$key), 0, 32);
    }

    private static function grants(Document $document): array
    {
        return json_decode($document->getAttribute('grants'), true, flags: JSON_THROW_ON_ERROR);
    }

    private static function present(Document $document): array
    {
        return [
            'key' => $document->getAttribute('key'),
            'access' => array_map(static fn (array $grant) => [
                'endpointId' => $grant['endpointId'],
                'environment' => $grant['environment'],
                'functionId' => $grant['functionId'],
            ], self::grants($document)),
        ];
    }
}
