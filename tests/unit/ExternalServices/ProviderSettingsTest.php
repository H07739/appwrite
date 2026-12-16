<?php

declare(strict_types=1);

namespace Tests\Unit\ExternalServices;

use Appwrite\Platform\Modules\ExternalServices\ContractOperation;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use stdClass;
use UnexpectedValueException;

final class ProviderSettingsTest extends TestCase
{
    public function test_settings_are_selected_for_authorized_adapters_in_the_active_profile_only(): void
    {
        $testSettings = (object) [
            'operation' => 'search',
            'tags' => ['testing'],
            'criteria' => (object) ['active' => true, 'min' => 0],
        ];
        $productionSettings = (object) ['operation' => 'offer', 'maxResults' => 12];
        $testProfile = (object) [
            'providerOptions' => ContractOperation::options((object) [
                'adapter' => (object) ['settings' => $testSettings],
                'otherAdapter' => (object) ['settings' => (object) ['operation' => 'details']],
                'legacyAdapter' => (object) [],
            ], ['adapter', 'otherAdapter', 'legacyAdapter']),
        ];
        $productionProfile = (object) [
            'providerOptions' => ContractOperation::options((object) [
                'adapter' => (object) ['settings' => $productionSettings],
            ], ['adapter']),
        ];

        $authorized = ['adapter' => '1', 'legacyAdapter' => '2'];
        $this->assertSame(['adapter' => $testSettings], ContractOperation::settingsForProviders($testProfile, $authorized));
        $this->assertSame(['adapter' => $productionSettings], ContractOperation::settingsForProviders($productionProfile, $authorized));
        $this->assertSame([], ContractOperation::settingsForProviders($testProfile, ['filter' => '3']));
        $this->assertSame([], ContractOperation::settingsForProviders(new stdClass, $authorized));
    }

    public function test_settings_accept_an_empty_object_and_the_exact_byte_limit(): void
    {
        $empty = new stdClass;
        $settings = (object) ['v' => str_repeat('a', 4088)];
        $this->assertSame(4096, strlen(json_encode($settings, JSON_THROW_ON_ERROR)));
        $profile = (object) [
            'providerOptions' => ContractOperation::options((object) [
                'adapter' => (object) ['settings' => $settings],
                'otherAdapter' => (object) ['settings' => $empty],
            ], ['adapter', 'otherAdapter']),
        ];
        $this->assertSame(
            ['adapter' => $settings, 'otherAdapter' => $empty],
            ContractOperation::settingsForProviders($profile, ['adapter' => '1', 'otherAdapter' => '2'])
        );
    }

    #[DataProvider('invalidSettings')]
    public function test_invalid_provider_settings_are_rejected(mixed $settings, string $message): void
    {
        $this->expectException(UnexpectedValueException::class);
        $this->expectExceptionMessage($message);

        ContractOperation::options((object) ['adapter' => (object) ['settings' => $settings]], ['adapter']);
    }

    public static function invalidSettings(): array
    {
        $nested = new stdClass;
        for ($depth = 0; $depth < 16; $depth++) {
            $nested = (object) ['nested' => $nested];
        }

        return [
            'array' => [[], 'JSON object'],
            'null' => [null, 'JSON object'],
            'oversized' => [(object) ['v' => str_repeat('a', 4089)], '4 KiB'],
            'too deep' => [$nested, '16 levels'],
        ];
    }
}
