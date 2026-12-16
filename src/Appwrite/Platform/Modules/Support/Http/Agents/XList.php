<?php

namespace Appwrite\Platform\Modules\Support\Http\Agents;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\Support\SupportRoster;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

class XList extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'listSupportAgents';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/support/agents')
            ->desc('List support-only accounts')
            ->groups(['api', 'support'])
            ->label('scope', 'project.write')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('apiKey')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(Document $project, User $user, string $mode, ?Key $apiKey, Database $db, Response $response): void
    {
        SupportRoster::requireAdministrator($project, $user, $mode, $apiKey, $db);
        $response->addHeader('Cache-Control', 'private, no-store')->json(['agents' => SupportRoster::list($db, $project)]);
    }
}
