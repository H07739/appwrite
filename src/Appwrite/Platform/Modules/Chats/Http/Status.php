<?php

namespace Appwrite\Platform\Modules\Chats\Http;

use Appwrite\Platform\Modules\Chats\Settings;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

class Status extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'getUserChatStatus';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/chats/status')
            ->desc('Check whether the project accepts user chats before signing in')
            ->groups(['api', 'chats'])
            ->label('scope', 'public')
            ->inject('project')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(Document $project, Database $platform, Response $response): void
    {
        $enabled = !$project->isEmpty() && $project->getId() !== 'console'
            && (new Settings($platform, (string) $project->getSequence()))->get()['enabled'];

        $response->addHeader('Cache-Control', 'no-store')->json(['enabled' => $enabled]);
    }
}
