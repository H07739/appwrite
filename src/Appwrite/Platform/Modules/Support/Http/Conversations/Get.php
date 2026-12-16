<?php

namespace Appwrite\Platform\Modules\Support\Http\Conversations;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\Support\Http\SupportAction;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Validator\Text;

class Get extends SupportAction
{
    public static function getName(): string
    {
        return 'getSupportConversation';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/support/conversations/:conversationId')
            ->desc('Get a support conversation and its messages')
            ->param('conversationId', '', new UID, 'Conversation ID.')
            ->param('before', '', new Text(36, 0), 'Return messages older than this message.', true);
        $this->supportRoute(write: false);
        $this->supportResources($this->action(...));
    }

    public function action(string $conversationId, string $before, Document $project, User $user, string $mode, ?Key $apiKey, Database $db, Response $response): void
    {
        $result = $this->store($project, $user, $mode, $apiKey, $db)->conversation($conversationId, $before);
        $response->addHeader('Cache-Control', 'private, no-store')->json($result);
    }
}
