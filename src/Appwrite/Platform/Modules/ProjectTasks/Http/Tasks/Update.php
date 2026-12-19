<?php

namespace Appwrite\Platform\Modules\ProjectTasks\Http\Tasks;

use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Validator\Range;

class Update extends Admin
{
    public static function getName(): string
    {
        return 'updateProjectTask';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_PUT)
            ->setHttpPath('/v1/project-tasks/:taskId')
            ->desc('Update a project task')
            ->param('taskId', '', new UID(), 'Task ID.')
            ->param('revision', null, new Range(1, PHP_INT_MAX, Range::TYPE_INTEGER), 'Revision of the task currently displayed.');
        $this->fields(optional: false);
        $this->adminRoute();
        $this->callback($this->action(...));
    }

    public function action(string $taskId, int $revision, string $title, string $description, string $status, string $priority, string $dueDate, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $store = $this->store($project, $user, $mode, $db);
        $task = $store->update($taskId, $revision, $title, $description, $status, $priority, $dueDate, $this->actor($user));
        $response->addHeader('Cache-Control', 'private, no-store')->json($task);
    }
}
