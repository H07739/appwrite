<?php

namespace Appwrite\Platform\Modules\Support\Http\Agents;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\Support\SupportRoster;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

class Delete extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'deleteSupportAgent';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(self::HTTP_REQUEST_METHOD_DELETE)
            ->setHttpPath('/v1/support/agents/:agentId')
            ->desc('Delete a support-only account')
            ->groups(['api', 'support'])
            ->label('scope', 'project.write')
            ->label('audits.event', 'support.agent.delete')
            ->label('audits.resource', 'support.agent/{request.agentId}')
            ->param('agentId', '', new UID, 'Agent user ID.')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('apiKey')
            ->inject('dbForPlatform')
            ->inject('dbForProject')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $agentId, Document $project, User $user, string $mode, ?Key $apiKey, Database $db, Database $dbForProject, Response $response): void
    {
        SupportRoster::requireAdministrator($project, $user, $mode, $apiKey, $db);
        SupportRoster::delete($db, $dbForProject, $project, $agentId);
        $response->noContent();
    }
}
