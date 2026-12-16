<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Endpoints;

use Appwrite\Platform\Modules\ExternalServices\EndpointStore;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;

class XList extends Admin
{
    public static function getName(): string
    {
        return 'listExternalServiceEndpoints';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/external-services')
            ->desc('List external service endpoints')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
        $this->adminRoute();
    }

    public function action(Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        $store = new EndpointStore($db, (string) $project->getSequence());
        $response->addHeader('Cache-Control', 'private, no-store')->json(['endpoints' => $store->list()]);
    }
}
