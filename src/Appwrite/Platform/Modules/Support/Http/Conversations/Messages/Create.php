<?php

namespace Appwrite\Platform\Modules\Support\Http\Conversations\Messages;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\Support\Http\SupportAction;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Validator\Text;

class Create extends SupportAction
{
    public static function getName(): string
    {
        return 'createSupportMessage';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/support/conversations/:conversationId/messages')
            ->desc('Send a message in a support conversation')
            ->param('conversationId', '', new UID, 'Conversation ID.')
            ->param('message', '', new Text(4000), 'Message text.');
        $this->supportRoute(write: true);
        $this->supportResources($this->action(...));
    }

    public function action(string $conversationId, string $message, Document $project, User $user, string $mode, ?Key $apiKey, Database $db, Response $response): void
    {
        $result = $this->store($project, $user, $mode, $apiKey, $db)->reply($conversationId, $message);
        $response->setStatusCode(Response::STATUS_CODE_CREATED);
        $response->addHeader('Cache-Control', 'private, no-store')->json($result);
    }
}
