<?php

namespace Appwrite\Platform\Modules\ExternalServices;

use Utopia\Database\Attribute;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\DateTime;
use Utopia\Database\Document;
use Utopia\Database\Exception\Duplicate;
use Utopia\Database\Exception\NotFound;
use Utopia\Database\Index;
use Utopia\Database\Query;

final class MetricsStore
{
    private const COLLECTION = 'externalServiceMetrics';

    public function __construct(private Database $db, private string $project)
    {
    }

    public function record(EndpointStore $endpoints, string $endpointId, string $sequence, string $environment, array $run): void
    {
        $this->db->getAuthorization()->skip(function () use ($endpoints, $endpointId, $sequence, $environment, $run) {
            $this->prepare();
            $endpoints->withCurrentEndpoint($endpointId, $sequence, function () use ($sequence, $environment, $run) {
                $time = DateTime::now();
                $this->accumulate($sequence, $environment, 'endpoint', '', $run, $time);
                foreach ($run['stages'] as $stage) {
                    $this->accumulate($sequence, $environment, $stage['stage'], $stage['functionId'], $stage, $time);
                }
            });
        });
    }

    public function summary(string $sequence, string $environment, array $providers, string $filter): array
    {
        return $this->db->getAuthorization()->skip(function () use ($sequence, $environment, $providers, $filter) {
            $entries = [];
            if (self::exists($this->db)) {
                $ids = [$this->id($sequence, $environment, 'endpoint', '')];
                foreach ($providers as $functionId) {
                    $ids[] = $this->id($sequence, $environment, 'provider', $functionId);
                }
                if ($filter !== '') {
                    $ids[] = $this->id($sequence, $environment, 'filter', $filter);
                }
                foreach (array_chunk($ids, 50) as $batch) {
                    $documents = $this->db->find(self::COLLECTION, [Query::equal('$id', $batch), Query::limit(count($batch))]);
                    foreach ($documents as $document) {
                        $entries[$document->getId()] = json_decode($document->getAttribute('counters'), true, flags: JSON_THROW_ON_ERROR);
                    }
                }
            }

            $read = function (string $stage, string $functionId) use ($entries, $sequence, $environment): array {
                $counters = $entries[$this->id($sequence, $environment, $stage, $functionId)] ?? self::emptyCounters();
                return [
                    'stage' => $stage,
                    'functionId' => $functionId,
                    ...self::withAverage($counters),
                ];
            };

            return [
                'endpoint' => $read('endpoint', ''),
                'providers' => array_map(fn (string $id) => $read('provider', $id), $providers),
                'filter' => $filter === '' ? null : $read('filter', $filter),
            ];
        });
    }

    public function recordContractProvider(string $operationId, string $environment, string $providerId, array $run, array $outcome, ?int $statusCode, string $functionId): void
    {
        $time = DateTime::now();
        $duration = $outcome['latencyMs'];
        $reason = $outcome['code'] ?? null;
        if ($reason === 'execution_failed' && $statusCode === 400) {
            $reason = 'input_rejected';
        }
        $this->accumulate('s:'.$operationId, $environment, 'contract-provider', $providerId, [
            'durationMs' => $duration, 'success' => $run['success'], 'itemCount' => $run['itemCount'],
        ], $time, [
            'at' => $time,
            'durationMs' => $duration,
            'totalMs' => $run['durationMs'],
            'success' => $run['success'],
            'itemCount' => $run['itemCount'],
            'errorCode' => $reason,
            'statusCode' => $statusCode,
            'functionId' => $functionId,
            'correlationId' => $outcome['correlationId'],
        ]);
    }

    public function contractProviderSummary(string $operationId, string $environment, string $providerId): array
    {
        $counters = self::emptyCounters();
        if (self::exists($this->db)) {
            $id = $this->id('s:'.$operationId, $environment, 'contract-provider', $providerId);
            $document = $this->db->getDocument(self::COLLECTION, $id);
            if (! $document->isEmpty()) {
                $counters = json_decode($document->getAttribute('counters'), true, flags: JSON_THROW_ON_ERROR);
            }
        }

        return self::withAverage($counters) + ['recent' => []];
    }

    public function deleteContractProvider(array $operationIds, string $environment, string $providerId): void
    {
        if ($operationIds === [] || ! self::exists($this->db)) {
            return;
        }
        foreach (array_chunk($operationIds, 50) as $batch) {
            $ids = array_map(fn (string $id) => $this->id('s:'.$id, $environment, 'contract-provider', $providerId), $batch);
            $this->db->deleteDocuments(self::COLLECTION, [Query::equal('project', [$this->project]), Query::equal('$id', $ids)]);
        }
    }

    private static function withAverage(array $counters): array
    {
        $count = $counters['requests'];
        $average = $count === 0 ? null : (int) round($counters['totalDurationMs'] / $count);
        unset($counters['totalDurationMs']);

        return [...$counters, 'averageMs' => $average];
    }

    public static function deleteFor(Database $db, string $project, ?string $sequence = null): void
    {
        if (! self::exists($db)) {
            return;
        }

        $queries = [Query::equal('project', [$project])];
        if ($sequence !== null) {
            $queries[] = Query::equal('endpoint', [$sequence]);
        }
        $db->deleteDocuments(self::COLLECTION, $queries);
    }

    private function accumulate(string $sequence, string $environment, string $stage, string $functionId, array $sample, string $time, ?array $details = null): void
    {
        $id = $this->id($sequence, $environment, $stage, $functionId);
        // Use a current read after locking the parent, even if the transaction already has a snapshot.
        $document = $this->db->getDocument(self::COLLECTION, $id, forUpdate: true);
        $counters = $document->isEmpty()
            ? self::emptyCounters()
            : json_decode($document->getAttribute('counters'), true, flags: JSON_THROW_ON_ERROR);

        $duration = $sample['durationMs'];
        $counters['requests']++;
        $counters[$sample['success'] ? 'succeeded' : 'failed']++;
        $counters['totalDurationMs'] += $duration;
        $counters['minMs'] = min($counters['minMs'] ?? $duration, $duration);
        $counters['maxMs'] = max($counters['maxMs'] ?? $duration, $duration);
        $counters['lastMs'] = $duration;
        $counters['lastSuccess'] = $sample['success'];
        $counters['lastItemCount'] = $sample['itemCount'];
        $counters['lastAt'] = $time;
        if ($details !== null) {
            $counters['recent'] = [$details, ...array_slice($counters['recent'] ?? [], 0, 9)];
        }

        $data = new Document(['counters' => json_encode($counters, JSON_THROW_ON_ERROR)]);
        if ($document->isEmpty()) {
            $data->setAttributes(['$id' => $id, 'project' => $this->project, 'endpoint' => $sequence]);
            $this->db->createDocument(self::COLLECTION, $data);

            return;
        }
        $this->db->updateDocument(self::COLLECTION, $id, $data);
    }

    private static function emptyCounters(): array
    {
        return [
            'requests' => 0,
            'succeeded' => 0,
            'failed' => 0,
            'totalDurationMs' => 0,
            'minMs' => null,
            'maxMs' => null,
            'lastMs' => null,
            'lastSuccess' => null,
            'lastItemCount' => null,
            'lastAt' => null,
        ];
    }

    private function id(string $sequence, string $environment, string $stage, string $functionId): string
    {
        return substr(hash('sha256', implode(':', [$this->project, $sequence, $environment, $stage, $functionId])), 0, 32);
    }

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
        if (self::exists($this->db)) {
            return;
        }

        try {
            $this->db->createCollection(Collection::create(
                id: self::COLLECTION,
                attributes: [
                    Attribute::string(key: 'project', size: 36, required: true),
                    Attribute::string(key: 'endpoint', size: 36, required: true),
                    Attribute::string(key: 'counters', size: 4096, required: true),
                ],
                indexes: [Index::key(key: 'external_metrics_project_endpoint', attributes: ['project', 'endpoint'])],
            ));
        } catch (Duplicate) {
            // Another request created the shared collection first.
        }
    }
}
