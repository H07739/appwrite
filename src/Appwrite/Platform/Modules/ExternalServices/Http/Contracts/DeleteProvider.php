<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Contracts;

use Appwrite\Platform\Modules\ExternalServices\ContractCatalog;
use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\Admin;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;

class DeleteProvider extends Admin
{
    public static function getName(): string
    {
        return 'deleteExternalContractProvider';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_DELETE)
            ->setHttpPath('/v1/external-service-sections/:sectionId/contracts/:contractId/providers/:providerId')
            ->desc('Delete a provider from a contract')
            ->param('sectionId', '', new UID, 'Section ID.')
            ->param('contractId', '', new UID, 'Contract ID.')
            ->param('providerId', '', new UID, 'Provider ID.')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
        $this->adminRoute();
    }

    public function action(string $sectionId, string $contractId, string $providerId, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        (new ContractCatalog($db, (string) $project->getSequence()))->deleteProvider($sectionId, $contractId, $providerId);
        $response->noContent();
    }
}
