<?php

namespace Appwrite\Platform\Modules\RemoteConfig\Http\Entries;

use Appwrite\Auth\Key;
use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\RemoteConfig\EntryStore;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Request;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;
use Utopia\Validator\Boolean;
use Utopia\Validator\Text;
use Utopia\Validator\WhiteList;

abstract class Admin extends Action
{
    use HTTP;

    protected function adminRoute(): void
    {
        $this->groups(['api', 'remote-config'])
            ->label('scope', 'project.write')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('apiKey')
            ->inject('session')
            ->inject('request')
            ->inject('dbForPlatform')
            ->inject('response');
    }

    protected function fields(bool $enabledOptional): void
    {
        $this->param('type', '', new WhiteList(EntryStore::TYPES, true), 'Entry value type.')
            ->param('value', '', new Text(EntryStore::MAX_BYTES, 0), 'Entry value, supplied as a string.')
            ->param('enabled', false, new Boolean(), 'Whether signed-in project users can read this entry.', $enabledOptional);
    }

    protected function store(Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $db): EntryStore
    {
        $this->authorize($project, $user, $mode, $apiKey, $session, $request, $db);

        return new EntryStore($db, (string) $project->getSequence());
    }

    protected function authorize(Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $db): void
    {
        $roles = $db->getAuthorization()->getRoles();
        if ($project->isEmpty() || $project->getId() === 'console' || $user->isEmpty()
            || $mode !== APP_MODE_ADMIN || $apiKey !== null || $session === null
            || $session->isEmpty() || $request->getHeaderLine('x-appwrite-jwt', '') !== ''
            || ! (in_array(User::ROLE_OWNER, $roles, true) || in_array(User::ROLE_ADMIN, $roles, true))) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }
    }
}
