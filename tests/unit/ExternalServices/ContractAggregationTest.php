<?php

declare(strict_types=1);

namespace Tests\Unit\ExternalServices;

use Appwrite\Platform\Modules\ExternalServices\ContractOperation;
use Appwrite\Platform\Modules\ExternalServices\Pipeline;
use Appwrite\Platform\Modules\ExternalServices\PipelineFailure;
use Appwrite\Platform\Modules\ExternalServices\RunMetrics;
use PHPUnit\Framework\TestCase;
use stdClass;
use Swoole\Coroutine;
use UnexpectedValueException;
use Utopia\Database\Document;

final class ContractAggregationTest extends TestCase
{
    private function configuration(string $mode): stdClass
    {
        return json_decode('{
            "contract":{"mode":"'.$mode.'"},
            "production":{"providers":["slow","fast","invalid","failure","late","after","disabled"],"filter":"",
                "providerOptions":{
                    "fast":{"id":"fast-public","priority":1},
                    "slow":{"priority":2},
                    "invalid":{"priority":3},
                    "after":{"priority":5},
                    "late":{"priority":4,"timeoutSeconds":1},
                    "disabled":{"enabled":false}
                }},
            "inputSchema":{"type":"object","additionalProperties":false},
            "resultSchema":{"type":"object","additionalProperties":false,"required":["id","currency"],
                "properties":{"id":{"type":"string"},"currency":{"type":"string","enum":["USD"]}}}
        }', flags: JSON_THROW_ON_ERROR);
    }

    private static function providerOutput(string $id, string $currency = 'USD'): Document
    {
        return new Document([
            'responseStatusCode' => 200,
            'responseBody' => json_encode(['data' => [['id' => $id, 'currency' => $currency]]], JSON_THROW_ON_ERROR),
        ]);
    }

    public function test_fast_results_and_timeouts_are_emitted_before_other_workers_finish(): void
    {
        $configuration = $this->configuration('stream');
        $contract = ContractOperation::fromConfiguration($configuration);
        $events = [];
        $finished = [];
        $executed = [];
        $result = null;
        Coroutine\run(function () use ($configuration, $contract, &$events, &$finished, &$executed, &$result): void {
            $result = (new Pipeline)->runContract(
                'search', 'production', new stdClass, null, $configuration, $contract,
                $contract->providers($configuration->production), 'trace-test',
                static function (string $function, string $body, int $timeout) use (&$finished, &$executed): Document {
                    $executed[] = [$function, json_decode($body, flags: JSON_THROW_ON_ERROR)->providerId, $timeout];
                    if ($function === 'failure') {
                        throw new PipelineFailure('provider', reason: 'execution_failed');
                    }
                    Coroutine::sleep(match ($function) {
                        'late' => 1.40,
                        'after' => 1.12,
                        'slow' => 0.15,
                        default => 0.02,
                    });
                    $finished[$function] = true;

                    return self::providerOutput($function, $function === 'invalid' ? 'EUR' : 'USD');
                },
                static function (array $event) use (&$events, &$finished): void {
                    $events[] = $event + ['finished' => array_keys($finished)];
                },
                new RunMetrics,
            );
        });

        $success = array_values(array_filter($events, static fn (array $event): bool => $event['type'] === 'provider_result'));
        $errors = array_column(array_filter($events, static fn (array $event): bool => $event['type'] === 'provider_error'), 'code', 'providerId');
        $this->assertSame(['fast-public', 'slow', 'after'], array_column($success, 'providerId'));
        $this->assertNotContains('slow', $success[0]['finished']);
        $this->assertSame('trace-test', $success[0]['correlationId']);
        $this->assertIsInt($success[0]['latencyMs']);
        $this->assertSame(['failure' => 'execution_failed', 'invalid' => 'invalid_output', 'late' => 'timeout'], $errors);
        $this->assertNotContains('late', end($events)['finished']);
        $this->assertSame('partial', $result['status']);
        $this->assertSame(6, $result['queriedProviders']);
        $this->assertSame(3, $result['succeededProviders']);
        $this->assertNotContains('disabled', array_column($executed, 0));
        $this->assertSame(1, array_column($executed, 2, 0)['late']);
    }

    public function test_direct_execution_only_retries_read_only_work_without_a_provider_offer(): void
    {
        $configuration = $this->configuration('direct');
        $configuration->contract->readOnly = true;
        $configuration->contract->fallback = true;
        $contract = ContractOperation::fromConfiguration($configuration);
        $providers = $contract->providers($configuration->production);
        $this->assertSame(['fast-public'], array_column($contract->target($providers, 'fast-public', 'offer-123'), 'id'));
        $this->assertSame([], $contract->target($providers, 'disabled', null));
        $calls = [];
        $configuration->production->filter = 'prices';
        $result = (new Pipeline)->runContract(
            'details', 'production', new stdClass, null, $configuration, $contract,
            $contract->target($providers, 'failure', null), 'trace-test',
            static function (string $adapter, string $body) use (&$calls): Document {
                $event = json_decode($body, flags: JSON_THROW_ON_ERROR);
                $calls[] = [$adapter, $event->providerId];
                if ($adapter === 'failure') {
                    throw new PipelineFailure('provider', reason: 'execution_failed');
                }

                return self::providerOutput($adapter === 'prices' ? $event->data[0]->id.'-filtered' : $adapter);
            },
            static function (): void {},
            new RunMetrics,
        );
        $this->assertSame([['failure', 'failure'], ['fast', 'fast-public'], ['prices', 'fast-public']], $calls);
        $this->assertSame('fast-public', $result['providerId']);
        $this->assertSame('fast-filtered', $result['data'][0]->id);
    }

    public function test_contract_rejects_open_objects_and_unsafe_fallback(): void
    {
        $configuration = $this->configuration('direct');
        $configuration->contract->fallback = true;
        try {
            ContractOperation::fromConfiguration($configuration);
            $this->fail('A stateful contract cannot use fallback.');
        } catch (UnexpectedValueException $error) {
            $this->assertStringContainsString('read-only', $error->getMessage());
        }
        $configuration->contract->fallback = false;
        $configuration->resultSchema->additionalProperties = true;
        $this->expectException(UnexpectedValueException::class);
        ContractOperation::fromConfiguration($configuration);
    }
}
