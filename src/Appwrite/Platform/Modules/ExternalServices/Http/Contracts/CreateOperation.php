<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Contracts;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\Admin;
use Appwrite\Platform\Modules\ExternalServices\ContractCatalog;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Validator\Text;
use Utopia\Validator\JSON\ObjectValidator;

class CreateOperation extends Admin
{
    public static function getName(): string
    {
        return 'createExternalContractOperation';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/external-service-sections/:sectionId/contracts/:contractId/operations')
            ->desc('Create a contract operation')
            ->param('name', '', new Text(36), 'Operation name.')
            ->param('sectionId', '', new UID, 'Section ID.')
            ->param('contractId', '', new UID, 'Contract ID.')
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

    public function action(string $name, string $sectionId, string $contractId, mixed $inputSchema, mixed $resultSchema, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        $name = trim($name);
        if (! preg_match('/^[A-Za-z][A-Za-z0-9_-]{0,35}$/D', $name)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Use an operation name like search or hotel-details.');
        }
        [$input, $result] = ContractCatalog::validateSchemas($inputSchema, $resultSchema);
        $store = new ContractCatalog($db, (string) $project->getSequence());
        $response->addHeader('Cache-Control', 'private, no-store')->setStatusCode(201)->json($store->createOperation($sectionId, $contractId, $name, $input, $result));
    }
}
