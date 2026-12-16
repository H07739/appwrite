<?php

namespace Appwrite\Platform\Modules\Support\Http\Conversations;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\Support\Http\SupportAction;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Validator\Boolean;

class Update extends SupportAction
{
    public static function getName(): string
    {
        return 'updateSupportConversationAssignment';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(self::HTTP_REQUEST_METHOD_PATCH)
            ->setHttpPath('/v1/support/conversations/:conversationId')
            ->desc('Claim or release a support conversation')
            ->param('conversationId', '', new UID, 'Conversation ID.')
            ->param('assigned', false, new Boolean, 'Claim the conversation when true. Release it when false.');
        $this->supportRoute(write: true);
        $this->supportResources($this->action(...));
    }

    public function action(string $conversationId, bool $assigned, Document $project, User $user, string $mode, ?Key $apiKey, Database $db, Response $response): void
    {
        $result = $this->store($project, $user, $mode, $apiKey, $db)->assignment($conversationId, $assigned);
        $response->addHeader('Cache-Control', 'private, no-store')->json($result);
    }
}
