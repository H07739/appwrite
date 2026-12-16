<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Variables;

use Appwrite\Platform\Modules\ExternalServices\EndpointStore;
use Appwrite\Platform\Modules\ExternalServices\VariableStore;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;

class XList extends VariablesAction
{
    public static function getName(): string
    {
        return 'listExternalServiceVariables';
    }

    public function __construct()
    {
        $this->define(self::HTTP_REQUEST_METHOD_GET, 'List external service variables and their access rules');
        $this->inject('project')->inject('user')->inject('mode')->inject('dbForPlatform')->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $endpointId, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        $projectId = (string) $project->getSequence();
        $service = $this->useService(new EndpointStore($db, $projectId), $endpointId);
        $response->addHeader('Cache-Control', 'private, no-store')->json([
            'variables' => (new VariableStore($db, $projectId, $service['sequence']))->list(),
        ]);
    }
}
