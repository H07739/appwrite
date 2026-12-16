<?php

namespace Appwrite\Platform\Modules\ExternalServices;

use JsonException;
use stdClass;
use Utopia\Database\Document;

final class Pipeline
{
    private const TIMEOUT = 24;

    private const MAX_ENTRIES = 500;

    private const MAX_BYTES = 1048576;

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

        $validateResult = static function (array $items) use ($resultContract): void {
            $encoded = json_encode($items);
            if ($encoded === false || strlen($encoded) > self::MAX_BYTES || ! array_all($items, $resultContract->matches(...))) {
                throw new PipelineFailure('result');
            }
        };

        if ($profile->filter !== '') {
            return $this->invoke($execute, $profile->filter, $event + ['data' => $items], $deadline, 'filter', null, $validateResult, $metrics);
        }

        $validateResult($items);

        return $items;
    }

    /**
     * @param  callable(string, string, int): ?Document  $execute
     * @param  callable(array): void  $validate
     */
    private function invoke(callable $execute, string $functionId, array $event, float $deadline, string $stage, ?int $index, callable $validate, ?RunMetrics $metrics): array
    {
        $timeout = (int) floor($deadline - microtime(true));
        $body = json_encode($event);
        if ($timeout < 1 || $body === false || strlen($body) > self::MAX_BYTES) {
            throw new PipelineFailure($stage, $index);
        }

        $run = function () use ($execute, $functionId, $body, $timeout, $stage, $index, $validate): array {
            $items = $this->readOutput($execute($functionId, $body, $timeout), $stage, $index);
            $validate($items);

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
