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
    private function invoke(callable $execute, string $functionId, array $event, float $deadline, string $stage, ?int $index, ?callable $validate, ?RunMetrics $metrics = null): array
    {
        $timeout = (int) floor($deadline - microtime(true));
        $body = json_encode($event);
        if ($timeout < 1 || $body === false || strlen($body) > self::MAX_BYTES) {
            throw new PipelineFailure($stage, $index);
        }

        $run = function () use ($execute, $functionId, $body, $timeout, $stage, $index, $validate): array {
            $items = $this->readOutput($execute($functionId, $body, $timeout), $stage, $index);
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
        if (! is_int($status) || $status < 200 || $status >= 300 || ! is_string($body) || strlen($body) > self::MAX_BYTES) {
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
