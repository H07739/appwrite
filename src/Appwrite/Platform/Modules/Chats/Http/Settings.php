<?php

namespace Appwrite\Platform\Modules\Chats\Http;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\Chats\Access;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Request;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

class Settings extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'getChatSettings';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/chats/settings')
            ->desc('Get user chat settings and eligible team contacts')
            ->groups(['api', 'chats'])
            ->label('scope', 'project.write')
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('apiKey')
            ->inject('session')
            ->inject('request')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $platform, Response $response): void
    {
        $access = new Access($project, $user, $mode, $apiKey, $session, $request, $platform);
        $response->addHeader('Cache-Control', 'private, no-store')->json([...$access->management()->get(), 'contacts' => $access->contacts()]);
    }
}
