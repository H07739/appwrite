<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Sections;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\Admin;
use Appwrite\Platform\Modules\ExternalServices\SectionStore;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Validator\Text;
use Utopia\Validator\WhiteList;

class Create extends Admin
{
    public static function getName(): string
    {
        return 'createExternalServiceSection';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/external-service-sections')
            ->desc('Create an external service section')
            ->param('name', '', new Text(128), 'Section name.')
            ->param('environment', '', new WhiteList(['test', 'production'], true), 'Section environment.')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
        $this->adminRoute();
    }

    public function action(string $name, string $environment, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        $name = trim($name);
        if ($name === '') {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a section name.');
        }
        $store = new SectionStore($db, (string) $project->getSequence());
        $response->addHeader('Cache-Control', 'private, no-store')->setStatusCode(201)->json($store->create($name, $environment));
    }
}
