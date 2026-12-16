<?php

namespace Appwrite\Platform\Modules\VCS\Http\GitHub\Setup;

use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Appwrite\Vcs\Factory;
use Appwrite\Vcs\GitHubSettings;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

class Get extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'getVCSGitHubSetup';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/vcs/github/setup')
            ->desc('Get GitHub setup status')
            ->groups(['api', 'vcs'])
            ->label('scope', 'vcs.write')
            ->inject('user')
            ->inject('mode')
            ->inject('platform')
            ->inject('gitHubSettings')
            ->inject('vcsFactory')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(User $user, string $mode, array $platform, GitHubSettings $settings, Factory $factory, Response $response): void
    {
        $configured = $factory->isConfigured('github');
        $canConfigure = $mode === APP_MODE_ADMIN && $settings->canConfigure($user);
        $response->addHeader('Cache-Control', 'private, no-store')->json([
            'configured' => $configured,
            'canConfigure' => $canConfigure && !$configured,
            'httpsReady' => GitHubSettings::consoleUrl($platform) !== null,
        ]);
    }
}
