<?php

namespace Appwrite\Platform\Modules\ExternalServices;

use Appwrite\Extend\Exception;
use stdClass;
use UnexpectedValueException;
use Utopia\Database\Attribute;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\Duplicate;
use Utopia\Database\Exception\NotFound;
use Utopia\Database\Id;
use Utopia\Database\Index;
use Utopia\Database\Query;
use Utopia\Database\Validator\UID;

final class ContractCatalog
{
    private const COLLECTION = 'externalSectionContracts';

    public function __construct(private Database $db, private string $project) {}

    public function list(string $sectionId): array
    {
        return $this->db->getAuthorization()->skip(function () use ($sectionId) {
            $this->requireSection($sectionId);
            $queries = [Query::equal('project', [$this->project]), Query::equal('section', [$sectionId]), Query::orderAsc('$sequence'), Query::limit(50)];
            try {
                $page = $this->db->find(self::COLLECTION, $queries);
            } catch (NotFound) {
                return [];
            }

            $contracts = [];
            $operations = [];
            while ($page !== []) {
                foreach ($page as $row) {
                    $entry = $this->present($row);
                    $parent = $row->getAttribute('parent', '');
                    if ($parent === '') {
                        $contracts[$entry['id']] = $entry;
                    } else {
                        $operations[$parent][] = $entry;
                    }
                }
                $page = count($page) === 50
                    ? $this->db->find(self::COLLECTION, [...$queries, Query::cursorAfter($page[49])])
                    : [];
            }
            foreach ($contracts as $id => &$contract) {
                $contract['operations'] = $operations[$id] ?? [];
            }

            return array_values($contracts);
        });
    }

    public function create(string $sectionId, string $name): array
    {
        return $this->db->getAuthorization()->skip(function () use ($sectionId, $name) {
            $this->requireSection($sectionId);
            return $this->insert(Id::unique(), $sectionId, '', $name, new stdClass);
        });
    }

    public function createOperation(string $sectionId, string $contractId, string $name, stdClass $input, stdClass $output): array
    {
        return $this->db->getAuthorization()->skip(function () use ($sectionId, $contractId, $name, $input, $output) {
            $this->requireSection($sectionId);
            try {
                $contract = $this->db->find(self::COLLECTION, [
                    Query::equal('project', [$this->project]), Query::equal('section', [$sectionId]),
                    Query::equal('$id', [$contractId]), Query::limit(1),
                ])[0] ?? new Document;
            } catch (NotFound) {
                $contract = new Document;
            }
            if ($contract->isEmpty() || $contract->getAttribute('parent', '') !== '') {
                throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'External service contract not found.');
            }

            $id = substr(hash('sha256', $contractId.':'.$name), 0, 32);
            return $this->insert($id, $sectionId, $contractId, $name, (object) ['inputSchema' => $input, 'resultSchema' => $output]);
        });
    }

    public function saveProvider(Database $projectDb, string $sectionId, string $contractId, ?string $providerId, string $name, stdClass $bindings): array
    {
        return $this->db->getAuthorization()->skip(fn () => $this->db->withTransaction(function () use ($projectDb, $sectionId, $contractId, $providerId, $name, $bindings) {
            $this->requireSection($sectionId);
            try {
                $row = $this->db->getDocument(self::COLLECTION, $contractId, forUpdate: true);
            } catch (NotFound) {
                $row = new Document;
            }
            if ($row->isEmpty() || (string) $row->getAttribute('project') !== $this->project
                || $row->getAttribute('section') !== $sectionId || $row->getAttribute('parent', '') !== '') {
                throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'External service contract not found.');
            }
            $contract = $this->contract($sectionId, $contractId);
            $operations = array_column($contract['operations'], 'id');
            $mapped = (array) $bindings;
            if ($operations === [] || array_diff($operations, array_keys($mapped)) || array_diff(array_keys($mapped), $operations)) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Select one Node.js function for every contract operation.');
            }

            $configuration = json_decode($row->getAttribute('configuration'), flags: JSON_THROW_ON_ERROR);
            $providers = $configuration->providers ?? [];
            if ($providerId !== null && ! in_array($providerId, array_column($providers, 'id'), true)) {
                throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'Contract provider not found.');
            }
            foreach ($mapped as $id) {
                if (! is_string($id) || ! (new UID)->isValid($id)) {
                    throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Select a valid Node.js function.');
                }
                $function = $projectDb->getAuthorization()->skip(fn () => $projectDb->getDocument('functions', $id));
                if ($function->isEmpty() || ! self::isNodeFunction($function)) {
                    throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Every operation needs an enabled Node.js function with an active deployment.');
                }
            }

            $entry = (object) ['id' => $providerId ?? Id::unique(), 'name' => $name, 'bindings' => $bindings];
            $configuration->providers = array_values(array_filter($providers, fn ($provider) => $provider->id !== $providerId));
            $configuration->providers[] = $entry;
            $json = json_encode($configuration, JSON_THROW_ON_ERROR);
            if (strlen($json) > 32768) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'This contract exceeds the saved configuration size.');
            }
            $this->db->updateDocument(self::COLLECTION, $contractId, new Document(['configuration' => $json]));
            return (array) $entry;
        }));
    }

    public static function isNodeFunction(Document $function): bool
    {
        return $function->getAttribute('enabled') && $function->getAttribute('deploymentId')
            && str_starts_with((string) $function->getAttribute('runtime'), 'node-');
    }

    public function execution(string $sectionId, string $contractId, string $operationId, string $environment, ?string $providerId): array
    {
        $section = (new SectionStore($this->db, $this->project))->get($sectionId);
        if ($section['environment'] !== $environment) {
            throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'This operation does not belong to the requested environment.');
        }
        $contract = $this->contract($sectionId, $contractId);
        $operations = array_column($contract['operations'], null, 'id');
        $operation = $operations[$operationId] ?? throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'Contract operation not found.');
        $profile = (object) ['providers' => [], 'filter' => '', 'providerOptions' => new stdClass];
        foreach ($contract['providers'] ?? [] as $provider) {
            if ($provider->id !== $providerId || array_diff_key($operations, (array) $provider->bindings) !== []) {
                continue;
            }
            $id = $provider->bindings->{$operationId};
            $profile->providers[] = $id;
            $profile->providerOptions->{$id} = (object) ['id' => $provider->id];
        }
        return ['configuration' => (object) [
            'contract' => (object) ['mode' => 'direct'],
            'inputSchema' => $operation['inputSchema'],
            'resultSchema' => $operation['resultSchema'],
            $environment => $profile,
        ]];
    }

    private function contract(string $sectionId, string $contractId): array
    {
        foreach ($this->list($sectionId) as $contract) {
            if ($contract['id'] === $contractId) {
                return $contract;
            }
        }
        throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'External service contract not found.');
    }

    public static function validateSchemas(mixed $inputSchema, mixed $resultSchema): array
    {
        $input = json_decode(json_encode($inputSchema, JSON_THROW_ON_ERROR), flags: JSON_THROW_ON_ERROR);
        $result = json_decode(json_encode($resultSchema, JSON_THROW_ON_ERROR), flags: JSON_THROW_ON_ERROR);
        if (! $input instanceof stdClass || ! $result instanceof stdClass) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Input and result schemas must be objects.');
        }
        try {
            new ItemContract($input, input: true, strict: true);
            new ItemContract($result, strict: true);
        } catch (UnexpectedValueException $error) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, $error->getMessage());
        }
        return [$input, $result];
    }

    public function updateOperation(string $sectionId, string $contractId, string $operationId, stdClass $input, stdClass $result): array
    {
        return $this->db->getAuthorization()->skip(fn () => $this->db->withTransaction(function () use ($sectionId, $contractId, $operationId, $input, $result) {
            $this->requireSection($sectionId);
            try {
                $row = $this->db->getDocument(self::COLLECTION, $operationId, forUpdate: true);
            } catch (NotFound) {
                $row = new Document;
            }
            if ($row->isEmpty() || (string) $row->getAttribute('project') !== $this->project
                || $row->getAttribute('section') !== $sectionId || $row->getAttribute('parent') !== $contractId) {
                throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'External service contract operation not found.');
            }

            $configuration = json_decode($row->getAttribute('configuration'), flags: JSON_THROW_ON_ERROR);
            $configuration->inputSchema = $input;
            $configuration->resultSchema = $result;
            $saved = $this->db->updateDocument(self::COLLECTION, $operationId, new Document([
                'configuration' => json_encode($configuration, JSON_THROW_ON_ERROR),
            ]));

            return $this->present($saved);
        }));
    }

    public static function deleteProject(Database $db, string $project): void
    {
        $db->getAuthorization()->skip(function () use ($db, $project) {
            try {
                $db->deleteDocuments(self::COLLECTION, [Query::equal('project', [$project])]);
            } catch (NotFound) {
                // No contract has been created yet.
            }
        });
    }

    private function requireSection(string $sectionId): void
    {
        (new SectionStore($this->db, $this->project))->get($sectionId);
    }

    private function insert(string $id, string $section, string $parent, string $name, stdClass $configuration): array
    {
        $document = new Document([
            '$id' => $id, 'project' => $this->project, 'section' => $section,
            'parent' => $parent, 'name' => $name,
            'configuration' => json_encode($configuration, JSON_THROW_ON_ERROR),
        ]);
        try {
            try {
                $saved = $this->db->createDocument(self::COLLECTION, $document);
            } catch (NotFound) {
                try {
                    $this->db->createCollection(Collection::create(
                        id: self::COLLECTION,
                        attributes: [
                            Attribute::string(key: 'project', size: 36, required: true),
                            Attribute::string(key: 'section', size: 36, required: true),
                            Attribute::string(key: 'parent', size: 36, required: false),
                            Attribute::string(key: 'name', size: 128, required: true),
                            Attribute::string(key: 'configuration', size: 32768, required: true),
                        ],
                        indexes: [Index::key(key: 'external_contract_section', attributes: ['project', 'section'])],
                    ));
                } catch (Duplicate) {
                    // A concurrent request initialized the catalog.
                }
                $saved = $this->db->createDocument(self::COLLECTION, $document);
            }
        } catch (Duplicate) {
            throw new Exception(Exception::DOCUMENT_ALREADY_EXISTS, 'This contract already has an operation with that name.');
        }

        return $this->present($saved);
    }

    private function present(Document $row): array
    {
        return [
            'id' => $row->getId(),
            'name' => $row->getAttribute('name'),
            ...(array) json_decode($row->getAttribute('configuration'), flags: JSON_THROW_ON_ERROR),
        ];
    }
}
