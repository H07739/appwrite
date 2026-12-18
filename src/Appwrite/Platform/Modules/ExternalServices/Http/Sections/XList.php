<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Sections;

use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\Admin;
use Appwrite\Platform\Modules\ExternalServices\SectionStore;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;

class XList extends Admin
{
    public static function getName(): string
    {
        return 'listExternalServiceSections';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/external-service-sections')
            ->desc('List external service sections')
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
        $store = new SectionStore($db, (string) $project->getSequence());
        $response->addHeader('Cache-Control', 'private, no-store')->json(['sections' => $store->list()]);
    }
}
