<?php

declare(strict_types=1);

namespace Tests\Unit\ExternalServices;

use Appwrite\Platform\Modules\ExternalServices\ItemContract;
use Appwrite\Platform\Modules\ExternalServices\Pipeline;
use Appwrite\Platform\Modules\ExternalServices\PipelineFailure;
use Appwrite\Platform\Modules\ExternalServices\RunMetrics;
use PHPUnit\Framework\TestCase;
use stdClass;
use Swoole\Coroutine;
use Swoole\Coroutine\Channel;
use UnexpectedValueException;
use Utopia\Database\Document;

final class PipelineTest extends TestCase
{
    private function schema(string $priceField): stdClass
    {
        return (object) [
            'type' => 'object',
            'required' => ['id', $priceField],
            'properties' => (object) [
                'id' => (object) ['type' => 'string'],
                $priceField => (object) ['type' => 'number'],
            ],
            'additionalProperties' => false,
        ];
    }

    private function configuration(): stdClass
    {
        return (object) [
            'test' => (object) ['providers' => ['mock'], 'filter' => ''],
            'production' => (object) ['providers' => ['one', 'two'], 'filter' => 'prices'],
            'providerSchema' => $this->schema('netPrice'),
            'resultSchema' => $this->schema('price'),
        ];
    }

    private function executionResult(array $data): Document
    {
        return new Document([
            'responseStatusCode' => 200,
            'responseBody' => json_encode(['data' => $data], JSON_THROW_ON_ERROR),
        ]);
    }

    public function test_production_merges_provider_results_before_filtering(): void
    {
        $invoked = [];
        $execute = function (string $id, string $body, int $timeout) use (&$invoked): Document {
            $invoked[] = $id;
            $event = json_decode($body);
            $this->assertSame('production', $event->environment);
            $this->assertSame('Baghdad', $event->input->city);
            $this->assertLessThanOrEqual(24, $timeout);

            if ($id !== 'prices') {
                return $this->executionResult([['id' => $id, 'netPrice' => 100]]);
            }

            $this->assertSame(['one', 'two'], array_column($event->data, 'id'));

            return $this->executionResult(array_map(fn (stdClass $item) => ['id' => $item->id, 'price' => $item->netPrice + 20], $event->data));
        };

        $metrics = new RunMetrics;
        $items = (new Pipeline)->run('hotels', 'production', (object) ['city' => 'Baghdad'], $this->configuration(), $execute, $metrics);
        $this->assertSame(['one', 'two', 'prices'], $invoked);
        $this->assertSame([120, 120], array_column($items, 'price'));
        $run = $metrics->finish(count($items));
        $this->assertTrue($run['success']);
        $this->assertSame(['one', 'two', 'prices'], array_column($run['stages'], 'functionId'));
        $this->assertSame(['provider', 'provider', 'filter'], array_column($run['stages'], 'stage'));
        $this->assertSame([1, 1, 2], array_column($run['stages'], 'itemCount'));
    }

    public function test_test_environment_uses_only_its_provider_and_enforces_final_schema(): void
    {
        $execute = function (string $id): Document {
            $this->assertSame('mock', $id);

            return $this->executionResult([['id' => 'mock', 'netPrice' => 100]]);
        };

        try {
            (new Pipeline)->run('hotels', 'test', new stdClass, $this->configuration(), $execute);
            self::fail('A result without price should have been rejected.');
        } catch (PipelineFailure $error) {
            $this->assertSame('result', $error->stage);
        }
    }

    public function test_provider_types_are_enforced_before_filtering(): void
    {
        $metrics = new RunMetrics;
        $execute = function (string $id): Document {
            $this->assertSame('one', $id);

            return $this->executionResult([['id' => 'one', 'netPrice' => '100']]);
        };

        try {
            (new Pipeline)->run('hotels', 'production', new stdClass, $this->configuration(), $execute, $metrics);
            self::fail('A provider returned a string in a number field.');
        } catch (PipelineFailure $error) {
            $this->assertSame('provider', $error->stage);
            $this->assertSame(1, $error->provider);
            $run = $metrics->finish(null);
            $this->assertFalse($run['success']);
            $this->assertSame(['one'], array_column($run['stages'], 'functionId'));
            $this->assertFalse($run['stages'][0]['success']);
        }
    }

    public function test_configurations_can_execute_more_than_four_providers(): void
    {
        $providers = array_map(fn (int $number) => 'provider-'.$number, range(1, 12));
        $configuration = $this->configuration();
        $configuration->production->providers = $providers;
        $configuration->production->filter = '';
        $configuration->resultSchema = $configuration->providerSchema;

        $items = (new Pipeline)->run(
            'hotels',
            'production',
            new stdClass,
            $configuration,
            fn (string $id) => $this->executionResult([['id' => $id, 'netPrice' => 100]]),
        );

        $this->assertSame($providers, array_column($items, 'id'));
    }

    public function test_stream_delivers_fast_provider_before_the_slow_provider_finishes(): void
    {
        $configuration = $this->configuration();
        $configuration->production = (object) ['providers' => ['slow', 'fast', 'broken'], 'filter' => ''];
        $configuration->resultSchema = $configuration->providerSchema;
        $events = [];
        $result = null;
        $metrics = new RunMetrics;

        Coroutine\run(function () use ($configuration, &$result, &$events, $metrics): void {
            $release = new Channel(1);
            $result = (new Pipeline)->runStream('hotels', 'production', new stdClass, $configuration, function (string $id) use ($release): ?Document {
                if ($id === 'broken' || ($id === 'slow' && $release->pop(2) === false)) {
                    return null;
                }

                return $this->executionResult([['id' => $id, 'netPrice' => 100]]);
            }, function (array $event) use (&$events, $release): void {
                $events[] = $event;
                if (($event['provider'] ?? null) === 2) {
                    $release->push(true);
                }
            }, $metrics);
        });

        $this->assertSame('started', $events[0]['type']);
        $this->assertLessThan(array_search(1, array_column($events, 'provider')), array_search(2, array_column($events, 'provider')));
        $this->assertSame(['fast', 'slow'], array_column($result['data'], 'id'));
        $this->assertSame('partial', $result['status']);
        $this->assertSame(1, $result['failedProviders']);
        $this->assertCount(3, $metrics->finish(2, false)['stages']);
    }

    public function test_stream_applies_result_filter_before_exposing_provider_rows(): void
    {
        $events = [];
        $result = null;
        $filterInput = null;
        Coroutine\run(function () use (&$result, &$events, &$filterInput): void {
            $result = (new Pipeline)->runStream('hotels', 'production', new stdClass, $this->configuration(), function (string $id, string $body) use (&$filterInput): Document {
                if ($id === 'one') {
                    Coroutine::sleep(0.03);
                }
                if ($id === 'prices') {
                    $filterInput = array_column(json_decode($body)->data, 'id');

                    return $this->executionResult([['id' => 'one', 'price' => 120]]);
                }

                return $this->executionResult([['id' => $id, 'netPrice' => 100]]);
            }, function (array $event) use (&$events): void {
                $events[] = $event;
            }, new RunMetrics);
        });

        $this->assertTrue($events[0]['filtered']);
        $this->assertSame(2, $events[1]['provider']);
        $this->assertArrayNotHasKey('data', $events[1]);
        $this->assertArrayNotHasKey('data', $events[2]);
        $this->assertSame(['one', 'two'], $filterInput);
        $this->assertSame('complete', $result['status']);
        $this->assertSame(120, $result['data'][0]->price);
    }

    public function test_unsupported_schema_keywords_are_rejected(): void
    {
        $this->expectException(UnexpectedValueException::class);

        new ItemContract((object) ['type' => 'object', '$ref' => 'remote-schema']);
    }
}
