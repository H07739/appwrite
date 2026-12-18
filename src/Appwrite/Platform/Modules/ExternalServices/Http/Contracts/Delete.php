<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Contracts;

use Appwrite\Platform\Modules\ExternalServices\ContractCatalog;
use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\Admin;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;

class Delete extends Admin
{
    public static function getName(): string
    {
        return 'deleteExternalContract';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_DELETE)
            ->setHttpPath('/v1/external-service-sections/:sectionId/contracts/:contractId')
            ->desc('Delete a section contract')
            ->param('sectionId', '', new UID, 'Section ID.')
            ->param('contractId', '', new UID, 'Contract ID.')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
        $this->adminRoute();
    }

    public function action(string $sectionId, string $contractId, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        (new ContractCatalog($db, (string) $project->getSequence()))->delete($sectionId, $contractId);
        $response->noContent();
    }
}
