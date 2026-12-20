<?php

namespace Appwrite\Platform\Modules\RemoteConfig\Http\Entries;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\RemoteConfig\Settings;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Request;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;

class XList extends Admin
{
    public static function getName(): string
    {
        return 'listRemoteConfigEntries';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/remote-config/entries')
            ->desc('List Remote Config entries');
        $this->adminRoute();
        $this->callback($this->action(...));
    }

    public function action(Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $db, Response $response): void
    {
        $store = $this->store($project, $user, $mode, $apiKey, $session, $request, $db);
        $response->addHeader('Cache-Control', 'private, no-store')->json(['entries' => $store->list(), 'settings' => (new Settings($db, (string) $project->getSequence()))->get()]);
    }
}
