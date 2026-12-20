<?php

namespace Appwrite\Platform\Modules\RemoteConfig\Http\Values;

use Appwrite\Auth\Key;
use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\RemoteConfig\EntryStore;
use Appwrite\Platform\Modules\RemoteConfig\Settings;
use Appwrite\Platform\Modules\Support\SupportRoster;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

class Get extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'getRemoteConfig';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/remote-config')
            ->desc('Read enabled Remote Config values')
            ->groups(['api', 'remote-config'])
            ->label('scope', 'public')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('apiKey')
            ->inject('session')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Database $db, Response $response): void
    {
        $roles = $db->getAuthorization()->getRoles();
        if ($project->isEmpty() || $project->getId() === 'console' || $mode !== APP_MODE_DEFAULT
            || $apiKey !== null || SupportRoster::isAgentAccount($user->getId())) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        $registered = !$user->isEmpty() && in_array(User::ROLE_USERS, $roles, true)
            && $session !== null && !$session->isEmpty()
            && $session->getAttribute('provider') !== SESSION_PROVIDER_ANONYMOUS;
        $viewer = $registered ? $user->getRoles($db->getAuthorization()) : [User::ROLE_GUESTS];
        $values = (new EntryStore($db, (string) $project->getSequence()))->values($viewer);
        $settings = (new Settings($db, (string) $project->getSequence()))->get();
        $response->addHeader('Cache-Control', 'private, no-store')->json([
            'values' => $values,
            'refreshIntervalSeconds' => $settings['refreshIntervalSeconds'],
        ]);
    }
}
