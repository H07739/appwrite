<?php

namespace Tests\Unit\Network;

use Appwrite\Extend\Exception;
use Appwrite\Network\OrganizationDomain;
use Appwrite\Network\SpaceshipDns;
use Appwrite\Platform\Modules\Teams\Http\Domain\Dns\Get as GetDnsRecords;
use PHPUnit\Framework\TestCase;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;

final class SpaceshipDnsTest extends TestCase
{
    public function test_list_accepts_query_string_offsets(): void
    {
        $validator = (new GetDnsRecords)->getParams()['offset']['validator'];

        $this->assertTrue($validator->isValid('0'));
        $this->assertTrue($validator->isValid('50'));
        $this->assertFalse($validator->isValid('-1'));
        $this->assertFalse($validator->isValid('5.5'));
        $this->assertFalse($validator->isValid('2147483648'));
    }

    public function test_wildcard_record_is_normalized_and_delete_uses_only_its_identity(): void
    {
        $record = [
            'type' => 'A',
            'name' => '*.Sites',
            'address' => '192.0.2.1',
            'ttl' => 600,
            'force' => true,
        ];
        $identity = ['type' => 'A', 'name' => '*.sites', 'address' => '192.0.2.1'];

        $this->assertSame($identity + ['ttl' => 600], SpaceshipDns::record($record, true));
        $this->assertSame($identity, SpaceshipDns::record($record, false));
    }

    public function test_txt_values_preserve_case(): void
    {
        $input = ['type' => 'TXT', 'name' => '_appwrite', 'value' => 'Proof=AbC'];
        $this->assertSame($input, SpaceshipDns::record($input, false));
    }

    public function test_ipv6_cannot_be_saved_in_an_ipv4_record(): void
    {
        $this->expectException(Exception::class);
        SpaceshipDns::record(['type' => 'A', 'name' => 'web', 'address' => '2001:db8::1'], true);
    }

    public function test_access_is_limited_to_the_configured_zone_and_organization_owner(): void
    {
        $configuration = [
            '_APP_DNS_SPACESHIP_TEAM' => 'operator',
            '_APP_DNS_SPACESHIP_ZONE' => 'example.com',
            '_APP_DNS_SPACESHIP_KEY' => 'test-key',
            '_APP_DNS_SPACESHIP_SECRET' => 'test-secret',
        ];
        $original = [];
        foreach ($configuration as $name => $value) {
            $original[$name] = \getenv($name);
            \putenv($name.'='.$value);
        }

        try {
            $owner = (new Authorization)->addRole('team:operator/owner');
            $member = (new Authorization)->addRole('team:operator');
            $team = new Document([
                '$id' => 'operator',
                'prefs' => [OrganizationDomain::PREFERENCE => 'example.com'],
            ]);

            $this->assertTrue(SpaceshipDns::available($team, $owner));
            $this->assertFalse(SpaceshipDns::available($team, $member));
            $team->setAttribute('prefs', [OrganizationDomain::PREFERENCE => 'other.example.com']);
            $this->assertFalse(SpaceshipDns::available($team, $owner));
        } finally {
            foreach ($original as $name => $value) {
                \putenv($value === false ? $name : $name.'='.$value);
            }
        }
    }
}
