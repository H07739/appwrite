<?php

namespace Appwrite\Platform\Modules\ExternalServices;

use JsonException;
use stdClass;
use Swoole\Coroutine;
use Swoole\Coroutine\Channel;
use Throwable;
use Utopia\Database\Document;

final class Pipeline
{
    private const TIMEOUT = 24;

    private const MAX_ENTRIES = 500;

    private const STREAM_CONCURRENCY = 8;

    public const MAX_BYTES = 1048576;

    /** @param callable(string, string, int): ?Document $execute */
    public function run(string $endpointId, string $environment, stdClass $input, stdClass $configuration, callable $execute, ?RunMetrics $metrics = null): array
    {
        $profile = $configuration->{$environment};
        $providerContract = new ItemContract($configuration->providerSchema ?? $configuration->resultSchema);
        $resultContract = new ItemContract($configuration->resultSchema);
        $deadline = microtime(true) + self::TIMEOUT;
        $event = ['endpointId' => $endpointId, 'environment' => $environment, 'input' => $input];

        $items = [];
        foreach ($profile->providers as $index => $functionId) {
            $remaining = self::MAX_ENTRIES - count($items);
            $validate = static function (array $batch) use ($providerContract, $remaining, $index): void {
                if (count($batch) > $remaining || ! array_all($batch, $providerContract->matches(...))) {
                    throw new PipelineFailure('provider', $index + 1);
                }
            };
            $batch = $this->invoke($execute, $functionId, $event, $deadline, 'provider', $index + 1, $validate, $metrics);
            array_push($items, ...$batch);
        }

        return $this->finish($profile->filter, $event, $items, $resultContract, $deadline, $execute, $metrics);
    }

    /**
     * Deliver completed providers in arrival order and reconcile the final result.
     *
     * @param  callable(string, string, int): ?Document  $execute
     * @param  callable(array): void  $emit
     */
    public function runStream(string $endpointId, string $environment, stdClass $input, stdClass $configuration, callable $execute, callable $emit, RunMetrics $metrics): array
    {
        $profile = $configuration->{$environment};
        $providerContract = new ItemContract($configuration->providerSchema ?? $configuration->resultSchema);
        $resultContract = new ItemContract($configuration->resultSchema);
        $hasFilter = $profile->filter !== '';
        $deadline = microtime(true) + self::TIMEOUT;
        $event = ['endpointId' => $endpointId, 'environment' => $environment, 'input' => $input];
        $total = count($profile->providers);
        $emit(['type' => 'started', 'totalProviders' => $total, 'filtered' => $hasFilter]);

        $completed = new Channel(self::STREAM_CONCURRENCY);
        $batches = [];
        $itemCount = 0;
        $bytes = 2; // Empty JSON array.
        $failed = 0;
        $active = 0;
        $next = 0;
        while ($next < $total || $active > 0) {
            while ($next < $total && $active < self::STREAM_CONCURRENCY) {
                $index = $next++;
                $functionId = $profile->providers[$index];
                $active++;
                $worker = Coroutine::create(function () use ($completed, $index, $functionId, $event, $deadline, $execute) {
                    $started = hrtime(true);
                    $items = null;
                    try {
                        $items = $this->invoke($execute, $functionId, $event, $deadline, 'provider', $index + 1, null);
                    } catch (Throwable $error) {
                        if (! $error instanceof PipelineFailure) {
                            error_log('External service provider failed: '.$error::class);
                        }
                    } finally {
                        $completed->push([$index, $items, RunMetrics::milliseconds($started)]);
                    }
                });
                if ($worker === false) {
                    $completed->push([$index, null, 0]);
                }
            }

            [$index, $batch, $duration] = $completed->pop();
            $active--;
            $functionId = $profile->providers[$index];
            $count = $batch === null ? 0 : count($batch);
            $encoded = $batch === null ? false : json_encode($batch);
            // The brackets of each provider array are replaced by one pair of
            // shared brackets and a comma only when both sides have results.
            $addedBytes = $count === 0 || $encoded === false ? 0 : strlen($encoded) - 2 + ($itemCount > 0 ? 1 : 0);
            if ($encoded === false || $itemCount + $count > self::MAX_ENTRIES || $bytes + $addedBytes > self::MAX_BYTES
                || ! array_all($batch, $providerContract->matches(...))
                || (! $hasFilter && ! array_all($batch, $resultContract->matches(...)))) {
                $failed++;
                $metrics->record('provider', $functionId, $duration, null);
                $emit(['type' => 'provider_error', 'provider' => $index + 1, 'message' => (new PipelineFailure('provider', $index + 1))->getMessage()]);

                continue;
            }

            $batches[$index] = $batch;
            $itemCount += $count;
            $bytes += $addedBytes;
            $metrics->record('provider', $functionId, $duration, $count);
            // Unfiltered values may include supplier-only data or omit required prices.
            $emit(['type' => 'provider', 'provider' => $index + 1, 'itemCount' => $count, ...($hasFilter ? [] : ['data' => $batch])]);
        }

        if ($failed === $total) {
            return ['type' => 'complete', 'status' => 'failed', 'failedProviders' => $failed, 'data' => []];
        }

        if ($hasFilter) {
            ksort($batches); // Preserve the configured provider order for existing filters.
        }
        $items = array_merge(...array_values($batches));

        try {
            $items = $this->finish($profile->filter, $event, $items, $resultContract, $deadline, $execute, $metrics);
        } catch (Throwable $error) {
            if (! $error instanceof PipelineFailure) {
                error_log('External service final stage failed: '.$error::class);
            }

            return ['type' => 'complete', 'status' => 'failed', 'failedProviders' => $failed, 'data' => [], 'message' => (new PipelineFailure('result'))->getMessage()];
        }

        return ['type' => 'complete', 'status' => $failed === 0 ? 'complete' : 'partial', 'failedProviders' => $failed, 'data' => $items];
    }

    /**
     * @param  list<array{id: string, functionId: string, priority: int, timeout: int}>  $providers
     * @param  callable(string, string, int, float): ?Document  $execute
     * @param  callable(array): void  $emit
     */
    public function runContract(
        string $endpointId,
        string $environment,
        stdClass $input,
        ?string $offerId,
        stdClass $configuration,
        ContractOperation $contract,
        array $providers,
        string $correlationId,
        callable $execute,
        callable $emit,
        RunMetrics $metrics,
    ): array {
        $filter = $configuration->{$environment}->filter;
        $resultContract = new ItemContract($configuration->resultSchema, strict: true);
        $providerContract = isset($configuration->providerSchema)
            ? new ItemContract($configuration->providerSchema)
            : $resultContract;
        $deadline = microtime(true) + ContractOperation::MAX_TIMEOUT;
        $base = ['endpointId' => $endpointId, 'environment' => $environment, 'input' => $input, 'correlationId' => $correlationId];
        if ($offerId !== null) {
            $base['offerId'] = $offerId;
        }
        $invoke = function (array $provider, float $expires) use ($base, $filter, $execute, $providerContract, $resultContract): array {
            $event = $base + ['providerId' => $provider['id']];
            $items = $this->invoke($execute, $provider['functionId'], $event, $expires, 'provider', null, null, enforceDeadline: true);
            if (! array_all($items, $providerContract->matches(...))) {
                throw new PipelineFailure('provider');
            }

            if ($filter !== '') {
                $items = $this->invoke($execute, $filter, $event + ['data' => $items], $expires, 'filter', null, null, enforceDeadline: true);
            }
            if (! array_all($items, $resultContract->matches(...))) {
                throw new PipelineFailure('result');
            }

            return $items;
        };

        $items = [];
        $bytes = 2;
        $queried = 0;
        $succeeded = 0;
        $failed = 0;
        $selected = null;
        $report = static function (array $provider, int $duration, ?array $batch, string $reason) use (
            &$items, &$bytes, &$succeeded, &$failed, &$selected, $correlationId, $emit, $metrics
        ): void {
            $event = ['providerId' => $provider['id'], 'latencyMs' => $duration, 'correlationId' => $correlationId];
            if ($batch !== null) {
                $encoded = json_encode($batch);
                $added = $batch === [] || $encoded === false ? 0 : strlen($encoded) - 2 + ($items === [] ? 0 : 1);
                if ($encoded === false || $bytes + $added > self::MAX_BYTES || count($items) + count($batch) > self::MAX_ENTRIES) {
                    $batch = null;
                    $reason = 'result_limit';
                } else {
                    $bytes += $added;
                }
            }

            $metrics->record('provider', $provider['functionId'], $duration, $batch === null ? null : count($batch));
            if ($batch === null) {
                $failed++;
                $emit(['type' => 'provider_error', ...$event, 'code' => $reason]);

                return;
            }

            $succeeded++;
            $selected = $provider['id'];
            array_push($items, ...$batch);
            $emit(['type' => 'provider_result', ...$event, 'normalizedData' => $batch]);
        };
        $done = static function () use (&$queried, &$succeeded, &$failed, &$selected, &$items, $contract, $providers, $correlationId, $emit): array {
            $result = [
                'type' => 'done', 'correlationId' => $correlationId, 'totalProviders' => count($providers),
                'queriedProviders' => $queried, 'succeededProviders' => $succeeded, 'failedProviders' => $failed,
                'status' => $succeeded === 0 ? 'failed' : ($failed > 0 ? 'partial' : 'complete'), 'data' => $items,
                ...($contract->mode === 'direct' ? ['providerId' => $selected] : []),
            ];
            $emit($result);

            return $result;
        };

        if ($contract->mode === 'direct') {
            foreach ($providers as $provider) {
                $started = microtime(true);
                if ($deadline - $started < 1) {
                    break;
                }
                $queried++;
                [$batch, $reason] = self::attempt($invoke, $provider, min($deadline, $started + $provider['timeout']));
                $report($provider, (int) round((microtime(true) - $started) * 1000), $batch, $reason);
                if ($succeeded > 0) {
                    break;
                }
            }

            return $done();
        }

        $emit(['type' => 'started', 'correlationId' => $correlationId, 'filtered' => false, 'totalProviders' => count($providers)]);
        $channel = new Channel(self::STREAM_CONCURRENCY);
        $active = [];
        $next = 0;
        $pending = 0;
        try {
            while ($next < count($providers) || $pending > 0) {
                while ($next < count($providers) && count($active) < self::STREAM_CONCURRENCY) {
                    $index = $next++;
                    $provider = $providers[$index];
                    $start = microtime(true);
                    if ($deadline - $start < 1) {
                        $report($provider, 0, null, 'timeout');

                        continue;
                    }
                    $expires = min($deadline, $start + $provider['timeout']);
                    $active[$index] = ['start' => $start, 'expires' => $expires];
                    $pending++;
                    $worker = Coroutine::create(static function () use ($channel, $index, $invoke, $provider, $expires): void {
                        [$batch, $reason] = self::attempt($invoke, $provider, $expires);
                        $channel->push([$index, $batch, $reason, microtime(true)]);
                    });
                    if ($worker === false) {
                        $channel->push([$index, null, 'execution_failed', microtime(true)]);
                    } else {
                        $queried++;
                    }
                }

                if ($pending === 0 && ($next === count($providers) || microtime(true) >= $deadline)) {
                    break;
                }

                // Expired workers can still unwind executor bookkeeping. Keep their
                // slots until they exit and retain the request context through cleanup.
                $nearest = $deadline;
                foreach ($active as $slot) {
                    $nearest = min($nearest, $slot['expires'] ?? $deadline);
                }
                $completion = $channel->pop(max(0.001, $nearest - microtime(true)));
                if ($completion !== false) {
                    [$index, $batch, $reason, $finished] = $completion;
                    $slot = $active[$index];
                    unset($active[$index]);
                    if (isset($slot['expires'])) {
                        $pending--;
                        $report($providers[$index], (int) round((min($finished, $slot['expires']) - $slot['start']) * 1000), $batch, $reason);
                    }
                }
                $now = microtime(true);
                foreach ($active as $index => $slot) {
                    if (isset($slot['expires']) && $slot['expires'] <= $now) {
                        unset($active[$index]['expires']);
                        $pending--;
                        $report($providers[$index], (int) round(($slot['expires'] - $slot['start']) * 1000), null, 'timeout');
                    }
                }
                if ($deadline - $now < 1) {
                    while ($next < count($providers)) {
                        $report($providers[$next++], 0, null, 'timeout');
                    }
                }
            }

            return $done();
        } finally {
            foreach ($active as $_) {
                $channel->pop();
            }
        }
    }

    private static function attempt(callable $invoke, array $provider, float $deadline): array
    {
        try {
            $items = $invoke($provider, $deadline);

            return microtime(true) < $deadline ? [$items, ''] : [null, 'timeout'];
        } catch (Throwable $error) {
            return [null, microtime(true) >= $deadline ? 'timeout' : ($error instanceof PipelineFailure ? $error->reason : 'execution_failed')];
        }
    }

    private function finish(string $filter, array $event, array $items, ItemContract $contract, float $deadline, callable $execute, ?RunMetrics $metrics): array
    {
        $validateResult = static function (array $items) use ($contract): void {
            $encoded = json_encode($items);
            if ($encoded === false || strlen($encoded) > self::MAX_BYTES || ! array_all($items, $contract->matches(...))) {
                throw new PipelineFailure('result');
            }
        };

        if ($filter !== '') {
            return $this->invoke($execute, $filter, $event + ['data' => $items], $deadline, 'filter', null, $validateResult, $metrics);
        }

        $validateResult($items);

        return $items;
    }

    /**
     * @param  callable(string, string, int): ?Document  $execute
     * @param  (callable(array): void)|null  $validate
     */
    private function invoke(callable $execute, string $functionId, array $event, float $deadline, string $stage, ?int $index, ?callable $validate, ?RunMetrics $metrics = null, bool $enforceDeadline = false): array
    {
        $timeout = (int) floor($deadline - microtime(true));
        $body = json_encode($event);
        if ($enforceDeadline && $deadline > microtime(true)) {
            $timeout = max(1, $timeout);
        }
        if ($timeout < 1 || $body === false || strlen($body) > self::MAX_BYTES) {
            throw new PipelineFailure($stage, $index, $timeout < 1 ? 'timeout' : 'invalid_output');
        }

        $run = function () use ($execute, $functionId, $body, $timeout, $stage, $index, $validate, $enforceDeadline, $deadline): array {
            $execution = $enforceDeadline
                ? $execute($functionId, $body, $timeout, $deadline)
                : $execute($functionId, $body, $timeout);
            $items = $this->readOutput($execution, $stage, $index);
            if ($validate !== null) {
                $validate($items);
            }

            return $items;
        };

        return $metrics ? $metrics->measure($stage, $functionId, $run) : $run();
    }

    private function readOutput(?Document $execution, string $stage, ?int $index): array
    {
        $status = $execution?->getAttribute('responseStatusCode', 0);
        $body = $execution?->getAttribute('responseBody', '');
        if (! is_int($status) || $status < 200 || $status >= 300) {
            throw new PipelineFailure($stage, $index, 'execution_failed');
        }
        if (! is_string($body) || strlen($body) > self::MAX_BYTES) {
            throw new PipelineFailure($stage, $index);
        }

        try {
            $output = json_decode($body, depth: 32, flags: JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            throw new PipelineFailure($stage, $index);
        }

        if (! $output instanceof stdClass || ! is_array($output->data ?? null) || ! array_is_list($output->data) || count($output->data) > self::MAX_ENTRIES) {
            throw new PipelineFailure($stage, $index);
        }

        return $output->data;
    }
}
