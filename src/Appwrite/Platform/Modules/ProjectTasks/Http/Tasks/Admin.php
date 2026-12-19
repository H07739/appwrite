<?php

namespace Appwrite\Platform\Modules\ProjectTasks\Http\Tasks;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\ProjectTasks\TaskStore;
use Appwrite\Utopia\Database\Documents\User;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;
use Utopia\Validator\Text;
use Utopia\Validator\WhiteList;

abstract class Admin extends Action
{
    use HTTP;

    protected function adminRoute(): void
    {
        $this->groups(['api', 'project-tasks'])
            ->label('scope', 'project.write')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('response');
    }

    protected function fields(bool $optional): void
    {
        $this->param('title', '', new Text(128), 'Task title.')
            ->param('description', '', new Text(2000, 0), 'Task description.', $optional)
            ->param('status', 'todo', new WhiteList(TaskStore::STATUSES, true), 'Task status.', $optional)
            ->param('priority', 'normal', new WhiteList(TaskStore::PRIORITIES, true), 'Task priority.', $optional)
            ->param('dueDate', '', new Text(10, 0), 'Due date in YYYY-MM-DD format or an empty string.', $optional);
    }

    protected function store(Document $project, User $user, string $mode, Database $db): TaskStore
    {
        $roles = $db->getAuthorization()->getRoles();
        if ($project->isEmpty() || $project->getId() === 'console' || $user->isEmpty()
            || $mode !== APP_MODE_ADMIN
            || ! (in_array(User::ROLE_OWNER, $roles, true) || in_array(User::ROLE_ADMIN, $roles, true))) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        return new TaskStore($db, (string) $project->getSequence());
    }

    protected function actor(User $user): string
    {
        $name = trim((string) $user->getAttribute('name', ''));

        return $name === '' ? 'Project member' : mb_substr($name, 0, 128);
    }
}
