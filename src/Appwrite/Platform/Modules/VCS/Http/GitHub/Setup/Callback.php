<?php

namespace Appwrite\Platform\Modules\VCS\Http\GitHub\Setup;

use Appwrite\Abuse\Limit;
use Appwrite\Extend\Exception;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Appwrite\Vcs\Factory;
use Appwrite\Vcs\GitHubSettings;
use Appwrite\Vcs\State;
use Utopia\Client\Client;
use Utopia\Console\Console;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;
use Utopia\Psr7\Header;
use Utopia\Psr7\Method;
use Utopia\Psr7\Request\Factory as RequestFactory;
use Utopia\Validator\Text;

class Callback extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'completeVCSGitHubSetup';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/vcs/github/setup/callback')
            ->desc('Finish GitHub App registration')
            ->groups(['api', 'vcs'])
            ->label('scope', 'public')
            ->label('error', APP_VIEWS_DIR . '/general/error.phtml')
            ->label('abuse', [Limit::attempts(['url', 'ip'], 20, 3600, everyone: true)])
            ->param('code', '', new Text(2048, 1), 'GitHub App manifest conversion code.')
            ->param('state', '', new Text(APP_LIMIT_VCS_STATE, 1), 'Signed GitHub App setup state.')
            ->inject('project')
            ->inject('user')
            ->inject('gitHubSettings')
            ->inject('vcsFactory')
            ->inject('dbForPlatform')
            ->inject('clientForOAuth2')
            ->inject('locks')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $code, string $state, Document $project, User $user, GitHubSettings $settings, Factory $factory, Database $db, Client $client, callable $locks, Response $response): void
    {
        $state = State::verify($state, ...GitHubSettings::stateKeys());
        if ($state === null || $state->isExpired()
            || !preg_match('/\A[a-zA-Z0-9_-]{1,2048}\z/', $code)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Restart GitHub setup from the Appwrite Console.');
        }

        if ($project->getId() !== 'console' || $state->userId !== $user->getId() || !$settings->canConfigure($user)) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        $target = $db->getAuthorization()->skip(fn () => $db->getDocument('projects', $state->projectId));
        if ($target->isEmpty() || !$db->getAuthorization()->skip(fn () => $user->isMember($db, (string) $target->getAttribute('teamInternalId', '')))) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        try {
            $locks('vcs:github:setup', 60, function () use ($code, $settings, $factory, $client) {
                if ($factory->isConfigured('github')) {
                    return;
                }

                $request = (new RequestFactory())->query(
                    Method::POST,
                    'https://api.github.com/app-manifests/' . rawurlencode($code) . '/conversions',
                    [],
                    [Header::ACCEPT => 'application/vnd.github+json', Header::USER_AGENT => 'Appwrite']
                );
                $github = $client->withTimeout(15)->withConnectTimeout(5)->sendRequest($request);
                if ($github->getStatusCode() !== 201) {
                    throw new \RuntimeException('GitHub App conversion failed.');
                }

                $body = json_decode((string) $github->getBody(), true, 512, JSON_THROW_ON_ERROR);
                $credentials = [
                    'appId' => (string) ($body['id'] ?? ''),
                    'appName' => $body['slug'] ?? null,
                    'clientId' => $body['client_id'] ?? null,
                    'clientSecret' => $body['client_secret'] ?? null,
                    'webhookSecret' => $body['webhook_secret'] ?? null,
                    'privateKey' => $body['pem'] ?? null,
                ];
                foreach ($credentials as $credential) {
                    if (!is_string($credential) || $credential === '') {
                        throw new \RuntimeException('GitHub returned incomplete App credentials.');
                    }
                }
                if (!ctype_digit($credentials['appId'])
                    || !preg_match('/\A[a-z0-9][a-z0-9-]*\z/', $credentials['appName'])
                    || openssl_pkey_get_private($credentials['privateKey']) === false) {
                    throw new \RuntimeException('GitHub returned invalid App credentials.');
                }

                $settings->save($credentials);
            });
        } catch (\Throwable $error) {
            // The GitHub response can carry private credentials. Never log it or expose it to the browser.
            Console::warning('GitHub App setup failed (' . $error::class . ').');
            $this->redirect($response, $state->failure);
            return;
        }

        $this->redirect($response, $state->success);
    }

    private function redirect(Response $response, string $url): void
    {
        $response->addHeader('Cache-Control', 'no-store')
            ->addHeader('Referrer-Policy', 'no-referrer')
            ->redirect($url);
    }
}
