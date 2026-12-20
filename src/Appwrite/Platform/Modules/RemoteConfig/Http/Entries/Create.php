<?php

namespace Appwrite\Platform\Modules\RemoteConfig\Http\Entries;

use Appwrite\Auth\Key;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Request;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Validator\Text;

class Create extends Admin
{
    public static function getName(): string
    {
        return 'createRemoteConfigEntry';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/remote-config/entries')
            ->desc('Create a Remote Config entry')
            ->param('key', '', new Text(64), 'Case-sensitive entry key.');
        $this->fields(enabledOptional: true);
        $this->adminRoute();
        $this->callback($this->action(...));
    }

    public function action(string $key, string $type, string $value, bool $enabled, ?string $audience, array $audienceIds, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $db, Response $response): void
    {
        $store = $this->store($project, $user, $mode, $apiKey, $session, $request, $db);
        $response->addHeader('Cache-Control', 'private, no-store')->setStatusCode(201)->json($store->create($key, $type, $value, $enabled, $audience, $audienceIds));
    }
}
