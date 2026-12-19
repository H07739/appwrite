<?php

namespace Appwrite\Platform\Modules\ProjectTasks\Http\Tasks;

use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;

class Create extends Admin
{
    public static function getName(): string
    {
        return 'createProjectTask';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/project-tasks')
            ->desc('Create a project task');
        $this->fields(optional: true);
        $this->adminRoute();
        $this->callback($this->action(...));
    }

    public function action(string $title, string $description, string $status, string $priority, string $dueDate, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $store = $this->store($project, $user, $mode, $db);
        $task = $store->create($title, $description, $status, $priority, $dueDate, $this->actor($user));
        $response->addHeader('Cache-Control', 'private, no-store')->setStatusCode(201)->json($task);
    }
}
