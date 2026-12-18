<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Contracts;

use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\Admin;
use Appwrite\Platform\Modules\ExternalServices\ContractCatalog;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Validator\JSON\ObjectValidator;

class UpdateOperation extends Admin
{
    public static function getName(): string
    {
        return 'updateExternalContractOperation';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_PUT)
            ->setHttpPath('/v1/external-service-sections/:sectionId/contracts/:contractId/operations/:operationId')
            ->desc('Update a contract operation’s schemas')
            ->param('sectionId', '', new UID, 'Section ID.')
            ->param('contractId', '', new UID, 'Contract ID.')
            ->param('operationId', '', new UID, 'Operation ID.')
            ->param('inputSchema', null, new ObjectValidator(12288), 'Input object schema.')
            ->param('resultSchema', null, new ObjectValidator(12288), 'Result item schema.')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
        $this->adminRoute();
    }

    public function action(string $sectionId, string $contractId, string $operationId, mixed $inputSchema, mixed $resultSchema, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        [$input, $result] = ContractCatalog::validateSchemas($inputSchema, $resultSchema);
        $store = new ContractCatalog($db, (string) $project->getSequence());
        $response->addHeader('Cache-Control', 'private, no-store')->json($store->updateOperation($sectionId, $contractId, $operationId, $input, $result));
    }
}
