<?php

namespace Appwrite\Platform\Modules\ProjectTasks\Http\Tasks;

use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;

class XList extends Admin
{
    public static function getName(): string
    {
        return 'listProjectTasks';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/project-tasks')
            ->desc('List project tasks');
        $this->adminRoute();
        $this->callback($this->action(...));
    }

    public function action(Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $store = $this->store($project, $user, $mode, $db);
        $response->addHeader('Cache-Control', 'private, no-store')->json(['tasks' => $store->list()]);
    }
}
