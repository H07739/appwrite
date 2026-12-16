<?php

namespace Appwrite\Platform\Modules\VisitorMap\Http;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\VisitorMap\Visits;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Redis;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;
use Utopia\Pools\Group;

class XList extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'listWebsiteVisits';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/visitor-map/visits')
            ->desc('List recent website visits')
            ->groups(['api', 'visitor-map'])
            ->label('scope', 'project.read')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('pools')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(Document $project, User $user, string $mode, Database $db, Group $pools, Response $response): void
    {
        $roles = $db->getAuthorization()->getRoles();
        if ($project->isEmpty() || $project->getId() === 'console' || $user->isEmpty()
            || $mode !== APP_MODE_ADMIN
            || (!in_array(User::ROLE_OWNER, $roles, true) && !in_array(User::ROLE_ADMIN, $roles, true))) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        $visits = $pools->get('visitorMap')->use(fn (Redis $redis) => (new Visits($redis, (string) $project->getSequence()))->list());
        $response->addHeader('Cache-Control', 'private, no-store')->json([
            'visits' => $visits,
            'limit' => Visits::MAX_VISITS,
        ]);
    }
}
