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
    public function run(string $endpointId, string $environment, stdClass $input, stdClass $configuration, callable $execute): array
    {
        $profile = $configuration->{$environment};
        $providerContract = new ItemContract($configuration->providerSchema ?? $configuration->resultSchema);
        $resultContract = new ItemContract($configuration->resultSchema);
        $deadline = microtime(true) + self::TIMEOUT;
        $event = ['endpointId' => $endpointId, 'environment' => $environment, 'input' => $input];

        $items = [];
        foreach ($profile->providers as $index => $functionId) {
            $batch = $this->invoke($execute, $functionId, $event, $deadline, 'provider', $index + 1);
            if (count($items) + count($batch) > self::MAX_ENTRIES || ! array_all($batch, $providerContract->matches(...))) {
                throw new PipelineFailure('provider', $index + 1);
            }
            array_push($items, ...$batch);
        }

        if ($profile->filter !== '') {
            $items = $this->invoke($execute, $profile->filter, $event + ['data' => $items], $deadline, 'filter');
        }

        $encoded = json_encode($items);
        if ($encoded === false || strlen($encoded) > self::MAX_BYTES || ! array_all($items, $resultContract->matches(...))) {
            throw new PipelineFailure('result');
        }

        return $items;
    }

    /** @param callable(string, string, int): ?Document $execute */
    private function invoke(callable $execute, string $functionId, array $event, float $deadline, string $stage, ?int $index = null): array
    {
        $timeout = (int) floor($deadline - microtime(true));
        $body = json_encode($event);
        if ($timeout < 1 || $body === false || strlen($body) > self::MAX_BYTES) {
            throw new PipelineFailure($stage, $index);
        }

        $execution = $execute($functionId, $body, $timeout);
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
