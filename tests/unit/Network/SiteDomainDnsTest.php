<?php

namespace Tests\Unit\Network;

use Appwrite\Extend\Exception;
use Appwrite\Network\SiteDomainDns;
use Appwrite\Network\SpaceshipDns;
use PHPUnit\Framework\TestCase;

final class SiteDomainDnsTest extends TestCase
{
    public function test_only_subdomains_inside_the_connected_zone_are_eligible(): void
    {
        $this->assertSame('web', SiteDomainDns::relativeName('web.example.com', 'example.com'));
        $this->assertSame('web.sites', SiteDomainDns::relativeName('web.sites.example.com', 'example.com'));
        $this->assertNull(SiteDomainDns::relativeName('example.com', 'example.com'));
        $this->assertNull(SiteDomainDns::relativeName('otherexample.com', 'example.com'));
        $this->assertNull(SiteDomainDns::relativeName('web.example.com.invalid', 'example.com'));
    }

    public function test_only_public_server_addresses_are_published(): void
    {
        $this->assertSame(
            ['type' => 'A', 'name' => 'web', 'address' => '8.8.8.8', 'ttl' => 300],
            SiteDomainDns::target('web', '127.0.0.1, 8.8.8.8', ''),
        );
        $this->assertSame('AAAA', SiteDomainDns::target('web', '', '2606:4700:4700::1111')['type']);
        $this->assertNull(SiteDomainDns::target('web', '10.0.0.2', 'fe80::1'));
    }

    public function test_publishing_is_idempotent_and_leaves_unrelated_records_in_place(): void
    {
        $record = ['type' => 'A', 'name' => 'web', 'address' => '8.8.8.8'];
        $records = [
            ['type' => 'TXT', 'name' => 'web', 'value' => 'owner'],
            ['type' => 'CNAME', 'name' => 'other', 'cname' => 'example.org'],
        ];

        $this->assertTrue(SpaceshipDns::needsAddress($record, $records));
        $this->assertFalse(SpaceshipDns::needsAddress($record, [...$records, $record]));
    }

    public function test_existing_routes_cannot_be_overwritten(): void
    {
        $this->expectException(Exception::class);
        SpaceshipDns::needsAddress(
            ['type' => 'A', 'name' => 'web', 'address' => '8.8.8.8'],
            [['type' => 'A', 'name' => 'web', 'address' => '1.1.1.1']],
        );
    }

    public function test_delegated_subzones_are_left_to_their_own_dns_servers(): void
    {
        $this->expectException(Exception::class);
        SpaceshipDns::needsAddress(
            ['type' => 'A', 'name' => 'web.sites', 'address' => '8.8.8.8'],
            [['type' => 'NS', 'name' => 'sites', 'nameserver' => 'ns.example.org']],
        );
    }
}
