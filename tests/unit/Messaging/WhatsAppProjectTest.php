<?php

namespace Tests\Unit\Messaging;

use Appwrite\Extend\Exception;
use Appwrite\Messaging\WhatsAppProject;
use Appwrite\Utopia\Database\Documents\User;
use PHPUnit\Framework\TestCase;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;

final class WhatsAppProjectTest extends TestCase
{
    private array $environment = [];

    protected function setUp(): void
    {
        foreach ([
            '_APP_WHATSAPP_WEB_PROJECT_ID' => '',
            '_APP_CONSOLE_DOMAIN_TEAM' => '',
            '_APP_EDITION' => 'self-hosted',
            '_APP_OPENSSL_KEY_CURRENT' => '1',
            '_APP_OPENSSL_KEY_V1' => 'synthetic-secure-key',
            '_APP_CONSOLE_WHITELIST_ROOT' => 'enabled',
        ] as $name => $value) {
            $this->environment[$name] = \getenv($name);
            \putenv($name.'='.$value);
        }
    }

    protected function tearDown(): void
    {
        foreach ($this->environment as $name => $value) {
            \putenv($value === false ? $name : $name.'='.$value);
        }
    }

    public function test_server_operator_can_claim_a_fresh_bridge(): void
    {
        $binding = new Document;
        $database = $this->createMock(Database::class);
        $database->method('getAuthorization')->willReturn(new Authorization);
        $database->method('getDocument')->willReturnCallback(function () use (&$binding): Document {
            return $binding;
        });
        $database->expects($this->once())->method('createDocument')
            ->with('whatsAppSettings', $this->isInstanceOf(Document::class))
            ->willReturnCallback(function (string $collection, Document $document) use (&$binding): Document {
                $binding = $document;

                return $document;
            });

        $project = new Document(['$id' => 'project', '$sequence' => '10']);
        $operator = new User(['$id' => 'admin', '$sequence' => '1']);
        $settings = new WhatsAppProject($database);
        $settings->bind($project, $operator);
        $settings->bind($project, $operator);

        $this->assertTrue($settings->isBound($project));
        $this->assertFalse($settings->isBound(new Document(['$id' => 'project', '$sequence' => '11'])));
        $this->expectException(Exception::class);
        $settings->bind(new Document(['$id' => 'other-project', '$sequence' => '20']), $operator);
    }

    public function test_a_non_operator_cannot_claim_an_unused_bridge(): void
    {
        $database = $this->createMock(Database::class);
        $database->method('getAuthorization')->willReturn(new Authorization);
        $database->method('getDocument')->willReturn(new Document);
        $database->expects($this->never())->method('createDocument');
        $this->expectException(Exception::class);

        (new WhatsAppProject($database))->bind(
            new Document(['$id' => 'project', '$sequence' => '10']),
            new User(['$id' => 'member', '$sequence' => '2']),
        );
    }

    public function test_legacy_otp_setting_is_preserved(): void
    {
        $database = $this->createStub(Database::class);
        $this->environment['_APP_WHATSAPP_WEB_PHONE_AUTH'] = \getenv('_APP_WHATSAPP_WEB_PHONE_AUTH');
        \putenv('_APP_WHATSAPP_WEB_PROJECT_ID=existing');
        \putenv('_APP_WHATSAPP_WEB_PHONE_AUTH=enabled');
        $settings = new WhatsAppProject($database);
        $project = new Document(['$id' => 'existing', '$sequence' => '8']);

        $this->assertTrue($settings->isBound($project));
        \putenv('_APP_WHATSAPP_WEB_PHONE_AUTH=disabled');
        $this->assertFalse($settings->isBound($project));
    }
}
