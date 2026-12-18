<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Contracts;

use Appwrite\Platform\Modules\ExternalServices\ContractCatalog;
use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\Admin;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;

class GetProviderMetrics extends Admin
{
    public static function getName(): string
    {
        return 'providerMetricsExternalContract';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/external-service-sections/:sectionId/contracts/:contractId/providers/:providerId/metrics')
            ->desc('Read a contract provider’s operation metrics')
            ->param('sectionId', '', new UID, 'Section ID.')
            ->param('contractId', '', new UID, 'Contract ID.')
            ->param('providerId', '', new UID, 'Provider ID.')
            ->param('operationId', '', new UID, 'Operation ID.')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
        $this->adminRoute();
    }

    public function action(string $sectionId, string $contractId, string $providerId, string $operationId, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        $summary = (new ContractCatalog($db, (string) $project->getSequence()))->providerMetrics($sectionId, $contractId, $providerId, $operationId);
        $response->addHeader('Cache-Control', 'private, no-store')->json($summary);
    }
}
