<?php

namespace Appwrite\Platform\Modules\Chats\Http;

use Appwrite\Abuse\Limit;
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

class Send extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'sendChatMessage';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/chats/:roomId/messages')
            ->desc('Send a message or reply')
            ->groups(['api', 'chats'])
            ->label('scope', 'global')
            ->param('roomId', null, new UID(), 'Chat ID.')
            ->param('text', null, new Text(4000, 1), 'Message text.')
            ->param('clientId', null, new UID(), 'Unique ID for retrying this send.')
            ->param('replyTo', '', new Text(36, 0), 'Optional message ID in this room.', true)
            ->label('abuse', [Limit::attempts(['projectId', 'url', 'userId'], 800)])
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

    public function action(string $roomId, string $text, string $clientId, string $replyTo, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $platform, Response $response): void
    {
        $access = new Access($project, $user, $mode, $apiKey, $session, $request, $platform);
        $response->addHeader('Cache-Control', 'private, no-store')->json($access->chat()->send($roomId, $text, $replyTo, $clientId));
    }
}
