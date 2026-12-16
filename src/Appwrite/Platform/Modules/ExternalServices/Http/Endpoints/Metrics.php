<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Endpoints;

use Appwrite\Platform\Modules\ExternalServices\EndpointStore;
use Appwrite\Platform\Modules\ExternalServices\MetricsStore;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Validator\WhiteList;

class Metrics extends Admin
{
    public static function getName(): string
    {
        return 'getExternalServiceMetrics';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/external-services/:endpointId/metrics/:environment')
            ->desc('Get external service request and duration metrics')
            ->param('endpointId', '', new UID, 'Endpoint ID.')
            ->param('environment', '', new WhiteList(['test', 'production'], true), 'Endpoint environment.')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
        $this->adminRoute();
    }

    public function action(string $endpointId, string $environment, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        $projectSequence = (string) $project->getSequence();
        $endpoint = (new EndpointStore($db, $projectSequence))->get($endpointId, includeSequence: true);
        $profile = $endpoint['configuration']->{$environment};
        $statistics = (new MetricsStore($db, $projectSequence))->summary($endpoint['sequence'], $environment, $profile->providers, $profile->filter);
        $response->addHeader('Cache-Control', 'private, no-store')->json($statistics);
    }
}
