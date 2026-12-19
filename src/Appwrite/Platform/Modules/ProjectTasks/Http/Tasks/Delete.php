<?php

namespace Appwrite\Platform\Modules\ProjectTasks\Http\Tasks;

use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Validator\Range;

class Delete extends Admin
{
    public static function getName(): string
    {
        return 'deleteProjectTask';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_DELETE)
            ->setHttpPath('/v1/project-tasks/:taskId')
            ->desc('Delete a project task')
            ->param('taskId', '', new UID(), 'Task ID.')
            ->param('revision', null, new Range(1, PHP_INT_MAX, Range::TYPE_INTEGER), 'Revision of the task currently displayed.');
        $this->adminRoute();
        $this->callback($this->action(...));
    }

    public function action(string $taskId, int $revision, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->store($project, $user, $mode, $db)->delete($taskId, $revision);
        $response->addHeader('Cache-Control', 'private, no-store')->noContent();
    }
}
