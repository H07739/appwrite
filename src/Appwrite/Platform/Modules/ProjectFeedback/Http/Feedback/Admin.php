<?php

namespace Appwrite\Platform\Modules\ProjectFeedback\Http\Feedback;

use Appwrite\Auth\Key;
use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\ProjectFeedback\Inbox;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Request;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

abstract class Admin extends Action
{
    use HTTP;

    protected function adminRoute(): void
    {
        $this->groups(['api', 'project-feedback'])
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

    protected function inbox(Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $db): Inbox
    {
        $roles = $db->getAuthorization()->getRoles();
        if ($project->isEmpty() || $project->getId() === 'console' || $user->isEmpty()
            || $mode !== APP_MODE_ADMIN || $apiKey !== null || $session === null || $session->isEmpty()
            || $request->getHeaderLine('x-appwrite-jwt', '') !== ''
            || ! (in_array(User::ROLE_OWNER, $roles, true) || in_array(User::ROLE_ADMIN, $roles, true))) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        return new Inbox($db, (string) $project->getSequence());
    }
}
