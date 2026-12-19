<?php

namespace Appwrite\Platform\Modules\Chats\Http;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\Chats\Access;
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

class Messages extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'listChatMessages';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/chats/:roomId/messages')
            ->desc('List recent messages in a conversation')
            ->groups(['api', 'chats'])
            ->label('scope', 'global')
            ->param('roomId', null, new UID(), 'Chat ID.')
            ->param('cursor', '', new Text(36, 0), 'Last item ID on the previous page.', true)
            ->param('view', 'all', new WhiteList(['all', 'starred']), 'All messages or personal starred messages.', true)
            ->param('after', '', new Text(36, 0), 'Get newer messages after this message ID, oldest first.', true)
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

    public function action(string $roomId, string $cursor, string $view, string $after, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $platform, Response $response): void
    {
        $access = new Access($project, $user, $mode, $apiKey, $session, $request, $platform);
        $response->addHeader('Cache-Control', 'private, no-store')->json($access->chat()->messages($roomId, $cursor, $view, $after));
    }
}
