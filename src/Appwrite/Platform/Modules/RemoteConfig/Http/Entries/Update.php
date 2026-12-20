<?php

namespace Appwrite\Platform\Modules\RemoteConfig\Http\Entries;

use Appwrite\Auth\Key;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Request;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Validator\Range;
use Utopia\Validator\Text;

class Update extends Admin
{
    public static function getName(): string
    {
        return 'updateRemoteConfigEntry';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_PUT)
            ->setHttpPath('/v1/remote-config/entries/:key')
            ->desc('Update a Remote Config entry')
            ->param('key', '', new Text(64), 'Case-sensitive entry key.')
            ->param('revision', null, new Range(1, PHP_INT_MAX, Range::TYPE_INTEGER), 'The current entry revision.');
        $this->fields(enabledOptional: false);
        $this->adminRoute();
        $this->callback($this->action(...));
    }

    public function action(string $key, int $revision, string $type, string $value, bool $enabled, ?string $audience, array $audienceIds, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $db, Response $response): void
    {
        $store = $this->store($project, $user, $mode, $apiKey, $session, $request, $db);
        $response->addHeader('Cache-Control', 'private, no-store')->json($store->update($key, $revision, $type, $value, $enabled, $audience, $audienceIds));
    }
}
