<?php

namespace Appwrite\Platform\Modules\Support\Http\Conversations\Call;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\Support\Http\SupportAction;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Validator\Text;
use Utopia\Validator\WhiteList;

class Update extends SupportAction
{
    public static function getName(): string
    {
        return 'updateSupportCall';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(self::HTTP_REQUEST_METHOD_PATCH)
            ->setHttpPath('/v1/support/conversations/:conversationId/call')
            ->desc('Invite, answer or end a support call')
            ->param('conversationId', '', new UID, 'Conversation ID.')
            ->param('operation', '', new WhiteList(['invite', 'answer', 'end']), 'Call state transition.')
            ->param('callId', '', new Text(36, 0), 'Existing call ID.', true)
            ->param('media', 'audio', new WhiteList(['audio', 'video']), 'Call media type.', true)
            ->param('sdp', '', new Text(24_000, 0), 'WebRTC session description.', true);
        $this->supportRoute(write: true);
        $this->supportResources($this->action(...));
    }

    public function action(string $conversationId, string $operation, string $callId, string $media, string $sdp, Document $project, User $user, string $mode, ?Key $apiKey, Database $db, Response $response): void
    {
        $result = $this->store($project, $user, $mode, $apiKey, $db)->updateCall($conversationId, $operation, $callId, $media, $sdp);
        $response->addHeader('Cache-Control', 'private, no-store')->json($result);
    }
}
