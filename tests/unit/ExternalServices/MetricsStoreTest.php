<?php

declare(strict_types=1);

namespace Tests\Unit\ExternalServices;

use Appwrite\Platform\Modules\ExternalServices\MetricsStore;
use PHPUnit\Framework\TestCase;
use Utopia\Database\Database;
use Utopia\Database\Document;

final class MetricsStoreTest extends TestCase
{
    public function test_recording_a_provider_run_adds_to_the_current_counter_after_waiting_for_a_writer(): void
    {
        $stored = new Document([
            '$id' => 'metric',
            'counters' => json_encode([
                'requests' => 1,
                'succeeded' => 1,
                'failed' => 0,
                'totalDurationMs' => 50,
                'minMs' => 50,
                'maxMs' => 50,
                'recent' => [['correlationId' => 'previous']],
            ], JSON_THROW_ON_ERROR),
        ]);
        $db = $this->createStub(Database::class);
        $db->method('getDocument')->willReturnCallback(
            static fn (string $_collection, string $_id, array $_queries = [], bool $forUpdate = false): Document => $forUpdate ? $stored : new Document()
        );
        $write = null;
        $save = static function (Document $document) use (&$write): Document {
            $write = json_decode($document->getAttribute('counters'), true, flags: JSON_THROW_ON_ERROR);

            return $document;
        };
        $db->method('createDocument')->willReturnCallback(static fn (string $_collection, Document $document) => $save($document));
        $db->method('updateDocument')->willReturnCallback(static fn (string $_collection, string $_id, Document $document) => $save($document));

        (new MetricsStore($db, '1'))->recordContractProvider(
            'operation',
            'test',
            'provider',
            ['durationMs' => 40, 'success' => false, 'itemCount' => null],
            ['latencyMs' => 30, 'code' => 'execution_failed', 'correlationId' => 'current'],
            400,
            'function',
        );

        $this->assertSame(2, $write['requests']);
        $this->assertSame(1, $write['succeeded']);
        $this->assertSame(1, $write['failed']);
        $this->assertSame(80, $write['totalDurationMs']);
        $this->assertSame(['current', 'previous'], array_column($write['recent'], 'correlationId'));
        $this->assertSame('input_rejected', $write['recent'][0]['errorCode']);
    }
}
