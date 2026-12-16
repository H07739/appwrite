<?php

namespace Appwrite\Platform\Modules\Support\Http\Agents;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\Support\SupportRoster;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Query;
use Utopia\Database\Validator\UID;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;
use Utopia\Validator\Boolean;

class Update extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'updateSupportAgent';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(self::HTTP_REQUEST_METHOD_PATCH)
            ->setHttpPath('/v1/support/agents/:agentId')
            ->desc('Enable or disable a support-only account')
            ->groups(['api', 'support'])
            ->label('scope', 'project.write')
            ->label('audits.event', 'support.agent.update')
            ->label('audits.resource', 'support.agent/{response.id}')
            ->param('agentId', '', new UID, 'Agent user ID.')
            ->param('enabled', false, new Boolean, 'Whether the agent can sign in and work on conversations.')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('apiKey')
            ->inject('dbForPlatform')
            ->inject('dbForProject')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $agentId, bool $enabled, Document $project, User $user, string $mode, ?Key $apiKey, Database $db, Database $dbForProject, Response $response): void
    {
        SupportRoster::requireAdministrator($project, $user, $mode, $apiKey, $db);
        $agent = SupportRoster::setEnabled($db, $project, $agentId, $enabled);
        if (! $enabled) {
            $dbForProject->getAuthorization()->skip(fn () => $dbForProject->withTransaction(function () use ($dbForProject, $agentId) {
                $dbForProject->deleteDocuments('sessions', [Query::equal('userId', [$agentId])]);
                $dbForProject->deleteDocuments('tokens', [Query::equal('userId', [$agentId])]);
            }));
            $dbForProject->purgeCachedDocument('users', $agentId);
        }

        $response->addHeader('Cache-Control', 'private, no-store')->json($agent);
    }
}
