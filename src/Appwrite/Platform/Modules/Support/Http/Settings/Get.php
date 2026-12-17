<?php

namespace Appwrite\Platform\Modules\Support\Http\Settings;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\Support\CallSettings;
use Appwrite\Platform\Modules\Support\Http\SupportAction;
use Appwrite\Platform\Modules\Support\SupportRoster;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;

class Get extends SupportAction
{
    public static function getName(): string
    {
        return 'getSupportCallSettings';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/support/settings')
            ->desc('Get support call settings for the project');
        $this->supportRoute();
        $this->supportResources($this->action(...));
    }

    public function action(Document $project, User $user, string $mode, ?Key $apiKey, Database $dbForPlatform, Response $response): void
    {
        SupportRoster::requireAdministrator($project, $user, $mode, $apiKey, $dbForPlatform);
        $response->addHeader('Cache-Control', 'private, no-store')
            ->json((new CallSettings($dbForPlatform, (string) $project->getSequence()))->describe());
    }
}
