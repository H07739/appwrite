<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Variables;

use Appwrite\Platform\Modules\ExternalServices\EndpointStore;
use Appwrite\Platform\Modules\ExternalServices\VariableStore;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;

class Delete extends VariablesAction
{
    public static function getName(): string
    {
        return 'deleteExternalServiceVariable';
    }

    public function __construct()
    {
        $this->define(self::HTTP_REQUEST_METHOD_DELETE, 'Delete an external service variable', hasKey: true);
        $this->inject('project')->inject('user')->inject('mode')->inject('dbForPlatform')->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $endpointId, string $key, Document $project, User $user, string $mode, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        $projectId = (string) $project->getSequence();
        $endpoints = new EndpointStore($db, $projectId);
        $service = $this->useService($endpoints, $endpointId);
        $endpoints->withCurrentEndpoint($endpointId, $service['sequence'], fn () => (new VariableStore($db, $projectId, $service['sequence']))->delete($key));
        $response->noContent();
    }
}
