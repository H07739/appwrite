<?php

namespace Appwrite\Platform\Modules\Support\Http\Centers;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\Support\Http\SupportAction;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Validator\Text;

class Create extends SupportAction
{
    public static function getName(): string
    {
        return 'createSupportCenter';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/support/centers')
            ->desc('Create a support center')
            ->param('name', '', new Text(128), 'Support center name.');
        $this->supportRoute(write: true);
        $this->supportResources($this->action(...));
    }

    public function action(string $name, Document $project, User $user, string $mode, ?Key $apiKey, Database $db, Response $response): void
    {
        $result = $this->store($project, $user, $mode, $apiKey, $db)->createCenter($name);
        $response->setStatusCode(Response::STATUS_CODE_CREATED);
        $response->addHeader('Cache-Control', 'private, no-store')->json($result);
    }
}
