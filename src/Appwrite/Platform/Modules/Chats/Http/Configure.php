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
use Utopia\Validator\Boolean;
use Utopia\Validator\Range;

class Configure extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'updateChatSettings';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_PUT)
            ->setHttpPath('/v1/chats/settings')
            ->desc('Enable or pause user chats')
            ->groups(['api', 'chats'])
            ->label('scope', 'project.write')
            ->param('enabled', null, new Boolean(), 'Allow user chats.')
            ->param('revision', null, new Range(0, PHP_INT_MAX, Range::TYPE_INTEGER), 'Current settings revision.')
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

    public function action(bool $enabled, int $revision, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $platform, Response $response): void
    {
        $access = new Access($project, $user, $mode, $apiKey, $session, $request, $platform);
        $response->addHeader('Cache-Control', 'private, no-store')->json($access->management()->save($enabled, $revision));
    }
}
