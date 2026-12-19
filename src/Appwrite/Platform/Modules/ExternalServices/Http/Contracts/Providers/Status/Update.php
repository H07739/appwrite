<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Contracts\Providers\Status;

use Appwrite\Platform\Modules\ExternalServices\ContractCatalog;
use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\Admin;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Validator\Boolean;

class Update extends Admin
{
    public static function getName(): string
    {
        return 'updateExternalContractProviderStatus';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_PATCH)
            ->setHttpPath('/v1/external-service-sections/:sectionId/contracts/:contractId/providers/:providerId/status')
            ->desc('Enable or disable a contract provider')
            ->param('sectionId', '', new UID(), 'Section ID.')
            ->param('contractId', '', new UID(), 'Contract ID.')
            ->param('providerId', '', new UID(), 'Provider ID.')
            ->param('enabled', null, new Boolean(), 'Whether the provider can execute contract operations.')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
        $this->adminRoute();
    }

    public function action(string $sectionId, string $contractId, string $providerId, bool $enabled, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        $catalog = new ContractCatalog($db, (string) $project->getSequence());
        $response->addHeader('Cache-Control', 'private, no-store')->json($catalog->updateProviderStatus($sectionId, $contractId, $providerId, $enabled));
    }
}
