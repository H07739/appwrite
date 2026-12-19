<?php

declare(strict_types=1);

namespace Tests\Unit\ExternalServices;

use Appwrite\Platform\Modules\ExternalServices\ContractCatalog;
use PHPUnit\Framework\TestCase;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;

final class ContractCatalogMetricsTest extends TestCase
{
    public function test_finishing_a_replaced_operation_does_not_restore_its_old_metrics(): void
    {
        $section = new Document([
            '$id' => 'section', 'name' => 'Section', 'environment' => 'test',
        ]);
        $contract = new Document([
            '$id' => 'contract', '$sequence' => '12', 'project' => '1', 'section' => 'section', 'parent' => '', 'name' => 'Contract',
            'configuration' => '{"providers":[{"id":"provider","name":"Provider","bindings":{"operation":"function"}}]}',
        ]);
        $operation = new Document([
            '$id' => 'operation', '$sequence' => '15', 'project' => '1', 'section' => 'section', 'parent' => 'contract',
            'name' => 'Operation',
            'configuration' => '{"inputSchema":{"type":"object","additionalProperties":false},"resultSchema":{"type":"object","additionalProperties":false}}',
        ]);

        $db = $this->createStub(Database::class);
        $db->method('getAuthorization')->willReturn(new Authorization());
        $db->method('getCollection')->willReturn(Collection::create(id: 'externalServiceMetrics'));
        $db->method('withTransaction')->willReturnCallback(static fn (callable $change) => $change());
        $db->method('find')->willReturnCallback(static fn (string $collection) => match ($collection) {
            'externalServiceSections' => [$section],
            'externalSectionContracts' => [$contract, $operation],
        });
        $metricWrites = [];
        $db->method('getDocument')->willReturnCallback(static fn (string $collection, string $id) => match ([$collection, $id]) {
            ['externalSectionContracts', 'contract'] => $contract,
            ['externalSectionContracts', 'operation'] => $operation,
            default => new Document(),
        });
        $db->method('createDocument')->willReturnCallback(static function (string $collection, Document $document) use (&$metricWrites): Document {
            $metricWrites[$collection][] = $document;

            return $document;
        });

        $catalog = new ContractCatalog($db, '1');
        $execution = $catalog->execution('section', 'contract', 'operation', 'test', 'provider');
        $this->assertSame('15', $execution['sequence']);
        $this->assertArrayNotHasKey('sequence', $catalog->list('section')[0]['operations'][0]);

        $run = ['durationMs' => 20, 'success' => true, 'itemCount' => 1];
        $outcome = ['latencyMs' => 10, 'correlationId' => 'test'];
        $operation->setAttribute('$sequence', '16');
        $catalog->recordProviderRun('section', 'contract', 'provider', 'operation', $execution['sequence'], 'test', $run, $outcome, 200, 'function');
        $this->assertSame([], $metricWrites);

        $current = $catalog->execution('section', 'contract', 'operation', 'test', 'provider');
        $this->assertSame('16', $current['sequence']);
        $catalog->recordProviderRun('section', 'contract', 'provider', 'operation', $current['sequence'], 'test', $run, $outcome, 200, 'function');
        $this->assertCount(1, $metricWrites['externalServiceMetrics']);
    }
}
