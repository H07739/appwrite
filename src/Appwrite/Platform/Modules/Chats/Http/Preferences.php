<?php

namespace Appwrite\Platform\Modules\Chats\Http;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\Chats\Access;
use Appwrite\Platform\Modules\Chats\Chat;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Request;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;
use Utopia\Validator\Text;
use Utopia\Validator\WhiteList;

class Preferences extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'updateChatRoom';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_PATCH)
            ->setHttpPath('/v1/chats/:roomId')
            ->desc('Update chat preferences, typing or read status')
            ->groups(['api', 'chats'])
            ->label('scope', 'global')
            ->param('roomId', null, new UID(), 'Chat ID.')
            ->param('action', null, new WhiteList(Chat::ROOM_ACTIONS), 'Action name.')
            ->param('value', null, new Text(36, 1), 'Message ID for read, star or unstar, otherwise 1 or 0.')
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

    public function action(string $roomId, string $action, string $value, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $platform, Response $response): void
    {
        $access = new Access($project, $user, $mode, $apiKey, $session, $request, $platform);
        $response->addHeader('Cache-Control', 'private, no-store')->json($access->chat()->update($roomId, $action, $value));
    }
}
