<?php

namespace Appwrite\Platform\Modules\RemoteConfig\Http\Entries;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\RemoteConfig\Settings;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Request;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Validator\Range;

class UpdateSettings extends Admin
{
    public static function getName(): string
    {
        return 'updateAppSettingsRefreshInterval';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_PUT)
            ->setHttpPath('/v1/remote-config/settings')
            ->desc('Set the client refresh interval for app settings')
            ->param('refreshIntervalSeconds', Settings::DEFAULT_SECONDS, new Range(Settings::MIN_SECONDS, Settings::MAX_SECONDS), 'The delay in seconds between app settings requests.')
            ->param('revision', 0, new Range(0, PHP_INT_MAX), 'The current settings revision.');
        $this->adminRoute();
        $this->callback($this->action(...));
    }

    public function action(int $refreshIntervalSeconds, int $revision, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $db, Response $response): void
    {
        $this->authorize($project, $user, $mode, $apiKey, $session, $request, $db);

        $settings = new Settings($db, (string) $project->getSequence());
        $response->addHeader('Cache-Control', 'private, no-store')->json($settings->save($refreshIntervalSeconds, $revision));
    }
}
