<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Endpoints;

use Appwrite\Extend\Exception;
use Appwrite\Utopia\Database\Documents\User;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

abstract class Admin extends Action
{
    use HTTP;

    protected function adminRoute(): void
    {
        $this->groups(['api', 'external-services'])->label('scope', 'project.write');
    }

    protected function authorize(Document $project, User $user, string $mode, Database $db): void
    {
        $roles = $db->getAuthorization()->getRoles();
        if ($project->isEmpty() || $project->getId() === 'console' || $user->isEmpty()
            || $mode !== APP_MODE_ADMIN
            || ! (in_array(User::ROLE_OWNER, $roles, true) || in_array(User::ROLE_ADMIN, $roles, true))) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }
    }
}
