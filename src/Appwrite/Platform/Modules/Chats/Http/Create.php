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
use Utopia\Validator\ArrayList;
use Utopia\Validator\Text;
use Utopia\Validator\WhiteList;

class Create extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'createChatRoom';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/chats')
            ->desc('Open a private chat or create a group')
            ->groups(['api', 'chats'])
            ->label('scope', 'global')
            ->param('kind', null, new WhiteList(['direct', 'group']), 'Conversation kind.')
            ->param('memberIds', null, new ArrayList(new UID(), 29), 'Public IDs of other participants.')
            ->param('title', '', new Text(80, 0), 'Required group title.', true)
            ->label('abuse', [Limit::attempts(['projectId', 'url', 'userId'], 40)])
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('apiKey')
            ->inject('session')
            ->inject('request')
            ->inject('dbForPlatform')
            ->inject('dbForProject')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $kind, array $memberIds, string $title, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $platform, Database $projectDB, Response $response): void
    {
        $access = new Access($project, $user, $mode, $apiKey, $session, $request, $platform);
        $response->addHeader('Cache-Control', 'private, no-store')->json($access->chat()->create($kind, $title, $access->recipients($projectDB, $memberIds)));
    }
}
