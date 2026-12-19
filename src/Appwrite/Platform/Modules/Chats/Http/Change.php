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
use Utopia\Validator\Range;
use Utopia\Validator\Text;
use Utopia\Validator\WhiteList;

class Change extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'updateChatMessage';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_PATCH)
            ->setHttpPath('/v1/chats/:roomId/messages/:messageId')
            ->desc('Edit, retract or react to a message')
            ->groups(['api', 'chats'])
            ->label('scope', 'global')
            ->param('roomId', null, new UID(), 'Chat ID.')
            ->param('messageId', null, new UID(), 'Message ID.')
            ->param('action', null, new WhiteList(['edit', 'delete', 'react']), 'Action name.')
            ->param('value', '', new Text(4000, 0), 'New text or emoji. Empty to remove a reaction.', true)
            ->param('revision', 0, new Range(0, PHP_INT_MAX, Range::TYPE_INTEGER), 'Current message revision, required to edit or retract.', true)
            ->label('abuse', [Limit::attempts(['projectId', 'url', 'userId'], 1000)])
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

    public function action(string $roomId, string $messageId, string $action, string $value, int $revision, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $platform, Response $response): void
    {
        $access = new Access($project, $user, $mode, $apiKey, $session, $request, $platform);
        $response->addHeader('Cache-Control', 'private, no-store')->json($access->chat()->change($roomId, $messageId, $action, $value, $revision));
    }
}
