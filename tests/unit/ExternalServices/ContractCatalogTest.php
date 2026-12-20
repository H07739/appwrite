<?php

declare(strict_types=1);

namespace Tests\Unit\ExternalServices;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\ExternalServices\ContractCatalog;
use Appwrite\Platform\Modules\ExternalServices\ContractOperation;
use PHPUnit\Framework\Attributes\DataProvider;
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
        $projectDb = $this->projectDatabase();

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

    public function test_provider_timeout_can_be_overridden_preserved_or_reset_to_inherit(): void
    {
        $catalog = $this->catalog($this->contract());
        $projectDb = $this->projectDatabase();
        $bindings = (object) ['operation' => 'new-function'];
        $readTimeout = static function () use ($catalog): int {
            $execution = $catalog->execution('section', 'contract', 'operation', 'test', 'provider')['configuration'];

            return ContractOperation::fromConfiguration($execution)->providers($execution->test)[0]['timeout'];
        };

        $this->assertSame(0, $catalog->list('section')[0]['providers'][0]->timeoutSeconds);
        $this->assertSame(ContractOperation::MAX_TIMEOUT, $readTimeout());
        $configured = $catalog->saveProvider($projectDb, 'section', 'contract', 'provider', 'Provider', $bindings, 5);
        $this->assertSame(5, $configured['timeoutSeconds']);
        $this->assertSame(5, $readTimeout());

        $disabled = $catalog->updateProviderStatus('section', 'contract', 'provider', false);
        $this->assertSame(5, $disabled['timeoutSeconds']);
        $edited = $catalog->saveProvider($projectDb, 'section', 'contract', 'provider', 'Changed', $bindings);
        $this->assertSame(5, $edited['timeoutSeconds']);
        $catalog->updateProviderStatus('section', 'contract', 'provider', true);
        $this->assertSame(5, $readTimeout());

        $reset = $catalog->saveProvider($projectDb, 'section', 'contract', 'provider', 'Changed', $bindings, 0);
        $this->assertSame(0, $reset['timeoutSeconds']);
        $this->assertSame(ContractOperation::MAX_TIMEOUT, $readTimeout());
    }

    public function test_provider_timeout_rejects_values_above_the_pipeline_limit(): void
    {
        $catalog = $this->catalog($this->contract());
        $projectDb = $this->projectDatabase();
        $this->expectException(Exception::class);
        $this->expectExceptionMessage('Provider timeout must be from 0 to '.ContractOperation::MAX_TIMEOUT.' seconds.');

        $catalog->saveProvider($projectDb, 'section', 'contract', 'provider', 'Provider', new \stdClass(), ContractOperation::MAX_TIMEOUT + 1);
    }

    #[DataProvider('supportedRuntimes')]
    public function test_provider_bindings_accept_enabled_deployments_for_supported_languages(string $runtime): void
    {
        $catalog = $this->catalog($this->contract());
        $saved = $catalog->saveProvider(
            $this->projectDatabase($runtime), 'section', 'contract', 'provider', 'Adapter',
            (object) ['operation' => 'new-function'],
        );
        $this->assertSame('new-function', $saved['bindings']->operation);
    }

    public static function supportedRuntimes(): array
    {
        return [['node-22'], ['python-3.12'], ['go-1.24']];
    }

    public function test_provider_rejects_an_unsupported_or_inactive_function(): void
    {
        $this->assertFalse(ContractCatalog::isSupportedFunction(new Document([
            'runtime' => 'ruby-3.3', 'enabled' => true, 'deploymentId' => 'deployed',
        ])));
        $this->assertFalse(ContractCatalog::isSupportedFunction(new Document([
            'runtime' => 'python-3.12', 'enabled' => true, 'deploymentId' => '',
        ])));
        $this->assertFalse(ContractCatalog::isSupportedFunction(new Document([
            'runtime' => 'go-1.24', 'enabled' => false, 'deploymentId' => 'deployed',
        ])));
    }

    private function projectDatabase(string $runtime = 'node-22'): Database
    {
        $projectDb = $this->createStub(Database::class);
        $projectDb->method('getAuthorization')->willReturn(new Authorization());
        $projectDb->method('getDocument')->willReturn(new Document([
            '$id' => 'new-function',
            'enabled' => true,
            'deploymentId' => 'deployment',
            'runtime' => $runtime,
        ]));

        return $projectDb;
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
