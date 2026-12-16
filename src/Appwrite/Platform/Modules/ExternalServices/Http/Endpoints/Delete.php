<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Endpoints;

use Appwrite\Platform\Modules\ExternalServices\EndpointStore;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;

class Delete extends Admin
{
    public static function getName(): string
    {
        return 'deleteExternalServiceEndpoint';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_DELETE)
            ->setHttpPath('/v1/external-services/:endpointId')
            ->desc('Delete an external service endpoint')
            ->label('audits.event', 'externalService.endpoint.delete')
            ->label('audits.resource', 'externalService/{request.endpointId}')
            ->param('endpointId', '', new UID, 'Endpoint ID.')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
        $this->adminRoute();
    }

    public function action(string $endpointId, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        (new EndpointStore($db, (string) $project->getSequence()))->delete($endpointId);
        $response->noContent();
    }
}
