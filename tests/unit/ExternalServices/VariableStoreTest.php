<?php

declare(strict_types=1);

namespace Tests\Unit\ExternalServices;

use Appwrite\Platform\Modules\ExternalServices\VariableStore;
use PHPUnit\Framework\TestCase;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;

final class VariableStoreTest extends TestCase
{
    public function testValuesAreLimitedToTheGrantedProviderGenerationAndEnvironment(): void
    {
        $grant = [
            'endpointId' => 'hotel-details',
            'endpointSequence' => '11',
            'environment' => 'test',
            'functionId' => 'hotel-provider',
            'functionSequence' => '21',
        ];
        $db = $this->createStub(Database::class);
        $db->method('getAuthorization')->willReturn(new Authorization);
        $db->method('getCollection')->willReturn(Collection::create(id: 'externalServiceVariables'));
        $db->method('find')->willReturn([
            new Document([
                '$id' => 'variable',
                'key' => 'PARTNER_KEY',
                'value' => 'fixture',
                'grants' => json_encode([$grant], JSON_THROW_ON_ERROR),
            ]),
        ]);
        $store = new VariableStore($db, '1', '10');

        $this->assertSame([
            'hotel-provider' => ['PARTNER_KEY' => 'fixture'],
        ], $store->forProviders('11', 'test', ['hotel-provider' => '21', 'other-provider' => '22']));
        $this->assertSame([], $store->forProviders('11', 'production', ['hotel-provider' => '21']));
        $this->assertSame([], $store->forProviders('12', 'test', ['hotel-provider' => '21']));
        $this->assertSame([], $store->forProviders('11', 'test', ['hotel-provider' => '23']));
        $this->assertSame([
            ['key' => 'PARTNER_KEY', 'access' => [
                ['endpointId' => 'hotel-details', 'environment' => 'test', 'functionId' => 'hotel-provider'],
            ]],
        ], $store->list());
    }
}
