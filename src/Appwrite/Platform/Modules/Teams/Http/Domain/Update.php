<?php

namespace Appwrite\Platform\Modules\Teams\Http\Domain;

use Appwrite\Extend\Exception;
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
use Utopia\Validator\Text;

class Update extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'updateOrganizationDomain';
    }

    public function __construct()
    {
        $this->setHttpMethod(Action::HTTP_REQUEST_METHOD_PATCH)
            ->setHttpPath('/v1/teams/:teamId/domain')
            ->desc('Update the organization domain')
            ->groups(['api', 'teams'])
            ->label('scope', 'teams.write')
            ->label('docs', false)
            ->label('audits.event', 'team.update')
            ->label('audits.resource', 'team/{response.$id}')
            ->label('sdk', new Method(
                namespace: 'teams',
                group: 'domain',
                name: 'updateOrganizationDomain',
                description: 'Set the organization domain or remove it by passing an empty string.',
                auth: [AuthType::SESSION],
                responses: [new SDKResponse(code: Response::STATUS_CODE_OK, model: Response::MODEL_ANY)],
            ))
            ->param('teamId', '', new UID, 'Organization ID.')
            ->param('domain', '', new Text(239, 0), 'Organization domain.')
            ->inject('project')
            ->inject('dbForProject')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $teamId, string $domain, Document $project, Database $dbForProject, Response $response): void
    {
        if ($project->getId() !== 'console') {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        $domain = \strtolower(\trim($domain));
        if ($domain !== '' && ! OrganizationDomain::isValid($domain)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Invalid organization domain.');
        }

        $team = $dbForProject->withTransaction(function () use ($teamId, $domain, $dbForProject): Document {
            $team = $dbForProject->getDocument('teams', $teamId, forUpdate: true);
            if ($team->isEmpty()) {
                throw new Exception(Exception::TEAM_NOT_FOUND);
            }

            $prefs = $team->getAttribute('prefs', []);
            if ($domain === '') {
                unset($prefs[OrganizationDomain::PREFERENCE]);
            } else {
                $prefs[OrganizationDomain::PREFERENCE] = $domain;
            }

            return $dbForProject->updateDocument('teams', $teamId, new Document(['prefs' => $prefs]));
        });

        $response->json([...OrganizationDomain::describe($team), 'verified' => null]);
    }
}
