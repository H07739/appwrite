<?php

declare(strict_types=1);

namespace Tests\Unit\ExternalServices;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\ExternalServices\ContractCatalog;
use PHPUnit\Framework\TestCase;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;

final class ContractCatalogTest extends TestCase
{
    public function test_disabled_provider_cannot_execute_and_keeps_its_bindings_when_edited(): void
    {
        $contract = $this->contract();
        $catalog = $this->catalog($contract);
        $projectDb = $this->createStub(Database::class);
        $projectDb->method('getAuthorization')->willReturn(new Authorization());
        $projectDb->method('getDocument')->willReturn(new Document([
            '$id' => 'new-function',
            'enabled' => true,
            'deploymentId' => 'deployment',
            'runtime' => 'node-22',
        ]));

        $provider = $catalog->list('section')[0]['providers'][0];
        $this->assertTrue($provider->enabled);
        $this->assertSame(['function'], $catalog->execution('section', 'contract', 'operation', 'test', 'provider')['configuration']->test->providers);

        $disabled = $catalog->updateProviderStatus('section', 'contract', 'provider', false);
        $this->assertFalse($disabled['enabled']);
        $this->assertSame('function', $disabled['bindings']->operation);
        $this->assertSame([], $catalog->execution('section', 'contract', 'operation', 'test', 'provider')['configuration']->test->providers);
        $this->assertFalse($catalog->list('section')[0]['providers'][0]->enabled);

        $edited = $catalog->saveProvider($projectDb, 'section', 'contract', 'provider', 'Updated name', (object) ['operation' => 'new-function']);
        $this->assertFalse($edited['enabled']);
        $this->assertSame([], $catalog->execution('section', 'contract', 'operation', 'test', 'provider')['configuration']->test->providers);

        $enabled = $catalog->updateProviderStatus('section', 'contract', 'provider', true);
        $this->assertTrue($enabled['enabled']);
        $this->assertSame('Updated name', $enabled['name']);
        $this->assertSame('new-function', $enabled['bindings']->operation);
        $this->assertSame(['new-function'], $catalog->execution('section', 'contract', 'operation', 'test', 'provider')['configuration']->test->providers);
    }

    public function test_provider_status_rejects_an_unknown_provider(): void
    {
        $catalog = $this->catalog($this->contract());
        $this->expectException(Exception::class);
        $this->expectExceptionMessage('Contract provider not found.');

        $catalog->updateProviderStatus('section', 'contract', 'missing', false);
    }

    private function contract(): Document
    {
        return new Document([
            '$id' => 'contract',
            'project' => '1',
            'section' => 'section',
            'parent' => '',
            'name' => 'Contract',
            'configuration' => '{"providers":[{"id":"provider","name":"Provider","bindings":{"operation":"function"}}]}',
        ]);
    }

    private function catalog(Document $contract): ContractCatalog
    {
        $section = new Document([
            '$id' => 'section',
            'name' => 'Section',
            'environment' => 'test',
        ]);
        $operation = new Document([
            '$id' => 'operation',
            'project' => '1',
            'section' => 'section',
            'parent' => 'contract',
            'name' => 'Operation',
            'configuration' => '{"inputSchema":{"type":"object","additionalProperties":false},"resultSchema":{"type":"object","additionalProperties":false}}',
        ]);

        $db = $this->createStub(Database::class);
        $db->method('getAuthorization')->willReturn(new Authorization());
        $db->method('withTransaction')->willReturnCallback(static fn (callable $change) => $change());
        $db->method('getDocument')->willReturn($contract);
        $db->method('find')->willReturnCallback(static fn (string $collection) => match ($collection) {
            'externalServiceSections' => [$section],
            'externalSectionContracts' => [$contract, $operation],
        });
        $db->method('updateDocument')->willReturnCallback(static fn (string $_collection, string $_id, Document $change): Document => $contract->setAttribute('configuration', $change->getAttribute('configuration')));

        return new ContractCatalog($db, '1');
    }
}
