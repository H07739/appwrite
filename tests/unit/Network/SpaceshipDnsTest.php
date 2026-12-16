<?php

namespace Tests\Unit\Network;

use Appwrite\Extend\Exception;
use Appwrite\Network\OrganizationDomain;
use Appwrite\Network\SpaceshipDns;
use Appwrite\Network\SpaceshipDnsConnection;
use Appwrite\Platform\Modules\Teams\Http\Domain\Dns\Connection\Get as GetDnsConnection;
use Appwrite\Platform\Modules\Teams\Http\Domain\Dns\Get as GetDnsRecords;
use Appwrite\Utopia\Response;
use PHPUnit\Framework\TestCase;
use Utopia\Database\Database;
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

    public function test_connection_status_requires_an_organization_owner(): void
    {
        $member = (new Authorization)->addRole('team:operator');
        $database = $this->createMock(Database::class);
        $response = $this->createStub(Response::class);
        $database->expects($this->never())->method('getDocument');

        $this->expectException(Exception::class);
        (new GetDnsConnection)->action('operator', new Document(['$id' => 'console']), $database, $response, $member);
    }

    public function test_saved_credentials_are_scoped_to_the_zone_and_hidden_from_status(): void
    {
        $database = $this->createStub(Database::class);
        $database->method('getAuthorization')->willReturn(new Authorization);
        $database->method('getDocument')->willReturn(new Document([
            'credentials' => ['zone' => 'example.com', 'key' => 'test-key', 'secret' => 'test-secret'],
        ]));
        $team = new Document([
            '$id' => 'operator',
            '$sequence' => '42',
            'prefs' => [OrganizationDomain::PREFERENCE => 'example.com'],
        ]);
        $connection = new SpaceshipDnsConnection($database);

        $this->assertInstanceOf(SpaceshipDns::class, $connection->provider($team));
        $this->assertTrue($connection->describe($team)['connected']);
        $this->assertArrayNotHasKey('key', $connection->describe($team));
        $this->assertArrayNotHasKey('secret', $connection->describe($team));
        $team->setAttribute('prefs', [OrganizationDomain::PREFERENCE => 'other.example.com']);
        $this->assertNull($connection->provider($team));
        $this->assertTrue($connection->describe($team)['hasStoredConnection']);
    }
}
