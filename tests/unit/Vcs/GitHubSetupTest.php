<?php

declare(strict_types=1);

namespace Tests\Unit\Vcs;

use Appwrite\Platform\Modules\VCS\Http\GitHub\Setup\Callback;
use Appwrite\Platform\Modules\VCS\Http\GitHub\Setup\Create;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Appwrite\Vcs\Factory;
use Appwrite\Vcs\GitHubSettings;
use Appwrite\Vcs\State;
use PHPUnit\Framework\TestCase;
use Psr\Http\Message\RequestInterface;
use Utopia\Cache\Adapter\None;
use Utopia\Cache\Cache;
use Utopia\Client\Adapter;
use Utopia\Client\Client;
use Utopia\Config\Config;
use Utopia\Database\Adapter\Memory;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Psr7\Response as PsrResponse;
use Utopia\Psr7\Stream;

final class GitHubSetupTest extends TestCase
{
    public function testManifestUsesThePublicConsoleAndSeparatesSetupFromInstallation(): void
    {
        $manifest = GitHubSettings::manifest('https://console.example.com');
        self::assertFalse($manifest['public']);
        self::assertTrue($manifest['request_oauth_on_install']);
        self::assertSame('https://console.example.com/v1/vcs/github/setup/callback', $manifest['redirect_url']);
        self::assertSame(['https://console.example.com/v1/vcs/github/callback'], $manifest['callback_urls']);
        self::assertSame('https://console.example.com/v1/vcs/github/events', $manifest['hook_attributes']['url']);
        self::assertSame('read', $manifest['default_permissions']['contents']);
        self::assertNull(GitHubSettings::consoleUrl(['consoleUrl' => 'http://localhost']));
        self::assertSame('https://example.com:444', GitHubSettings::consoleUrl(['consoleUrl' => 'https://example.com:444/console']));
    }

    public function testCallbackStoresCredentialsSecurelyAndDoesNotExchangeAgain(): void
    {
        $env = [
            '_APP_EDITION' => 'self-hosted',
            '_APP_CONSOLE_DOMAIN_TEAM' => '',
            '_APP_CONSOLE_WHITELIST_ROOT' => 'enabled',
            '_APP_OPENSSL_KEY_CURRENT' => '1',
            '_APP_OPENSSL_KEY_V1' => bin2hex(random_bytes(32)),
        ];
        $previous = [];
        foreach ($env as $name => $value) {
            $previous[$name] = getenv($name);
            putenv($name . '=' . $value);
        }

        try {
            $adapter = new Memory();
            $cache = new Cache(new None());
            $db = (new Database($adapter, $cache))->setDatabase('test')->setNamespace('github_setup');
            $schema = Config::getParam('collections')['console']['vcsSettings'];
            $db->getAuthorization()->skip(function () use ($db, $schema) {
                $db->create();
                $db->createCollection(Collection::create(id: 'vcsSettings', attributes: $schema['attributes']));
                $db->createCollection(Collection::create(id: 'projects'));
                $db->createDocument('projects', new Document(['$id' => 'test-project']));
            });

            $privateKey = openssl_pkey_new(['private_key_bits' => 2048]);
            self::assertNotFalse($privateKey);
            openssl_pkey_export($privateKey, $pem);
            $githubBody = new Stream(json_encode([
                'id' => 75942,
                'slug' => 'appwrite-fixture',
                'client_id' => 'fixture-client',
                'client_secret' => 'fixture-client-secret',
                'webhook_secret' => 'fixture-webhook-secret',
                'pem' => $pem,
            ], JSON_THROW_ON_ERROR));
            $http = $this->createMock(Adapter::class);
            $http->method('withTimeout')->willReturnSelf();
            $http->method('withConnectTimeout')->willReturnSelf();
            $http->expects(self::once())->method('sendRequest')->with(self::callback(
                static fn (RequestInterface $request) => $request->getMethod() === 'POST'
                    && (string) $request->getUri() === 'https://api.github.com/app-manifests/conversion-code/conversions'
            ))->willReturn(new PsrResponse(201, body: $githubBody));
            $client = new Client($http);

            $user = $this->getMockBuilder(User::class)
                ->setConstructorArgs([['$id' => 'operator', '$sequence' => '1']])
                ->onlyMethods(['isMember'])
                ->getMock();
            $user->expects(self::exactly(2))->method('isMember')->willReturn(true);
            $settings = new GitHubSettings($db);
            self::assertTrue($settings->canConfigure($user));
            self::assertFalse($settings->canConfigure(new User(['$id' => 'another-user', '$sequence' => '2'])));
            $factory = new Factory($cache, $client, gitHubSettings: $settings);
            $startResponse = $this->getMockBuilder(Response::class)->disableOriginalConstructor()
                ->onlyMethods(['addHeader', 'json'])->getMock();
            $startResponse->method('addHeader')->willReturnSelf();
            $signed = '';
            $startResponse->expects(self::once())->method('json')->willReturnCallback(function (array $payload) use (&$signed): void {
                self::assertSame('https://console.example.com/v1/vcs/github/setup/callback', $payload['manifest']['redirect_url']);
                $signed = $payload['state'];
            });
            (new Create())->action(
                new Document(['$id' => 'test-project']),
                $user,
                APP_MODE_ADMIN,
                ['consoleUrl' => 'https://console.example.com'],
                $settings,
                $factory,
                $startResponse,
            );
            self::assertNull(State::verify($signed, $env['_APP_OPENSSL_KEY_V1']));
            $state = State::verify($signed, ...GitHubSettings::stateKeys());
            self::assertNotNull($state);

            $response = $this->getMockBuilder(Response::class)->disableOriginalConstructor()
                ->onlyMethods(['addHeader', 'redirect'])->getMock();
            $response->method('addHeader')->willReturnSelf();
            $response->expects(self::exactly(2))->method('redirect')->with($state->success);
            $locks = static fn ($key, $ttl, $callback) => $callback();

            for ($attempt = 0; $attempt < 2; $attempt++) {
                (new Callback())->action('conversion-code', $signed, new Document(['$id' => 'console']), $user, $settings, $factory, $db, $client, $locks, $response);
            }

            self::assertTrue($factory->isConfigured('github'));
            self::assertSame('appwrite-fixture', $factory->getGitHubAppName());
            self::assertSame('fixture-webhook-secret', $factory->getWebhookSecret('github'));

            $stored = $adapter->getDocument($db->findCollection('vcsSettings'), 'github')->getAttribute('credentials');
            self::assertIsString($stored);
            self::assertStringNotContainsString('fixture-client-secret', $stored);
            self::assertStringNotContainsString('PRIVATE KEY', $stored);
        } finally {
            foreach ($previous as $name => $value) {
                putenv($value === false ? $name : $name . '=' . $value);
            }
        }
    }
}
