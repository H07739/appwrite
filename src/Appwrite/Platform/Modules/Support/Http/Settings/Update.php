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
use Utopia\Validator\Text;

class Update extends SupportAction
{
    public static function getName(): string
    {
        return 'updateSupportCallSettings';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_PATCH)
            ->setHttpPath('/v1/support/settings')
            ->desc('Update support call settings for the project')
            ->label('audits.event', 'project.update')
            ->label('audits.resource', 'project/{project.$id}')
            ->param('stunUrl', '', new Text(512, 0), 'STUN server URL.')
            ->param('turnUrl', '', new Text(512, 0), 'TURN server URL. Pass an empty value to disable it.')
            ->param('turnSecret', '', new Text(512, 0), 'Shared secret for the TURN server.', true);
        $this->supportRoute(write: true);
        $this->supportResources($this->action(...));
    }

    public function action(string $stunUrl, string $turnUrl, #[\SensitiveParameter] string $turnSecret, Document $project, User $user, string $mode, ?Key $apiKey, Database $dbForPlatform, Response $response): void
    {
        SupportRoster::requireAdministrator($project, $user, $mode, $apiKey, $dbForPlatform);
        $settings = new CallSettings($dbForPlatform, (string) $project->getSequence());
        $settings->save($stunUrl, $turnUrl, $turnSecret);
        $response->addHeader('Cache-Control', 'private, no-store')->json($settings->describe());
    }
}
