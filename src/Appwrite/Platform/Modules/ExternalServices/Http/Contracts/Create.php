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

class Create extends Admin
{
    public static function getName(): string
    {
        return 'createExternalSectionContract';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/external-service-sections/:sectionId/contracts')
            ->desc('Create an external service contract')
            ->param('name', '', new Text(128), 'Contract name.')
            ->param('sectionId', '', new UID, 'Section ID.')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
        $this->adminRoute();
    }

    public function action(string $name, string $sectionId, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        $name = trim($name);
        if ($name === '') {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a contract name.');
        }
        $store = new ContractCatalog($db, (string) $project->getSequence());
        $response->addHeader('Cache-Control', 'private, no-store')->setStatusCode(201)->json($store->create($sectionId, $name));
    }
}
