<?php

namespace Appwrite\Platform\Modules\Teams\Http\Domain;

use Appwrite\Abuse\Limit;
use Appwrite\Extend\Exception;
use Appwrite\Network\ManagedConsoleDomain;
use Appwrite\Network\OrganizationDomain;
use Appwrite\Platform\Action;
use Appwrite\SDK\AuthType;
use Appwrite\SDK\Method;
use Appwrite\SDK\Response as SDKResponse;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Platform\Scope\HTTP;
use Utopia\Validator\Boolean;

class Get extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'getOrganizationDomain';
    }

    public function __construct()
    {
        $this->setHttpMethod(Action::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/teams/:teamId/domain')
            ->desc('Get the organization domain')
            ->groups(['api', 'teams'])
            ->label('scope', 'teams.read')
            ->label('docs', false)
            ->label('abuse', [Limit::attempts(['projectId', 'userId', 'url'], 30, seconds: 60)])
            ->label('sdk', new Method(
                namespace: 'teams',
                group: 'domain',
                name: 'getOrganizationDomain',
                description: 'Get the organization domain and its DNS ownership record.',
                auth: [AuthType::SESSION],
                responses: [new SDKResponse(code: Response::STATUS_CODE_OK, model: Response::MODEL_ANY)],
            ))
            ->param('teamId', '', new UID, 'Organization ID.')
            ->param('verify', false, new Boolean(loose: true), 'Check DNS ownership.', true)
            ->inject('project')
            ->inject('dbForProject')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $teamId, bool $verify, Document $project, Database $dbForProject, Response $response): void
    {
        if ($project->getId() !== 'console') {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        $team = $dbForProject->getDocument('teams', $teamId);
        if ($team->isEmpty()) {
            throw new Exception(Exception::TEAM_NOT_FOUND);
        }

        $response->addHeader('Cache-Control', 'private, no-store')->json([
            ...OrganizationDomain::describe($team),
            'verified' => $verify ? OrganizationDomain::verify($team) : null,
            'console' => ManagedConsoleDomain::describe($teamId, OrganizationDomain::configured($team)),
        ]);
    }
}
