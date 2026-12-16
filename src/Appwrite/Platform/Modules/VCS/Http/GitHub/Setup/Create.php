<?php

namespace Appwrite\Platform\Modules\VCS\Http\GitHub\Setup;

use Appwrite\Abuse\Limit;
use Appwrite\Extend\Exception;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Appwrite\Vcs\Factory;
use Appwrite\Vcs\GitHubSettings;
use Appwrite\Vcs\State;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

class Create extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'startVCSGitHubSetup';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/vcs/github/setup')
            ->desc('Prepare GitHub App registration')
            ->groups(['api', 'vcs'])
            ->label('scope', 'vcs.write')
            ->label('abuse', [Limit::attempts(['url', 'ip'], 20, 3600, everyone: true)])
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('platform')
            ->inject('gitHubSettings')
            ->inject('vcsFactory')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(Document $project, User $user, string $mode, array $platform, GitHubSettings $settings, Factory $factory, Response $response): void
    {
        if ($project->isEmpty() || $project->getId() === 'console' || $mode !== APP_MODE_ADMIN || !$settings->canConfigure($user)) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        if ($factory->isConfigured('github')) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'GitHub is already configured.');
        }

        $consoleUrl = GitHubSettings::consoleUrl($platform);
        if ($consoleUrl === null) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Configure a public HTTPS Console URL before connecting GitHub.');
        }

        $target = $consoleUrl . '/projects/' . rawurlencode($project->getId()) . '/settings';
        $state = State::create(
            $project->getId(),
            $user->getId(),
            $target . '?githubSetup=connected#github-setup',
            $target . '?githubSetup=failed#github-setup',
        );
        $response->addHeader('Cache-Control', 'private, no-store')->json([
            'manifest' => GitHubSettings::manifest($consoleUrl),
            'state' => $state->encode(GitHubSettings::stateKeys()[0]),
        ]);
    }
}
