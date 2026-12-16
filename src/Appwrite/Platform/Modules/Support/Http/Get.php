<?php

namespace Appwrite\Platform\Modules\Support\Http;

use Appwrite\Auth\Key;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Validator\Text;

class Get extends SupportAction
{
    public static function getName(): string
    {
        return 'getSupportOverview';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/support')
            ->desc('List support centers and conversations')
            ->param('centerId', '', new Text(36, 0), 'Support center ID.', true)
            ->param('before', '', new Text(36, 0), 'Return conversations older than this conversation.', true);
        $this->supportRoute(write: false);
        $this->supportResources($this->action(...));
    }

    public function action(string $centerId, string $before, Document $project, User $user, string $mode, ?Key $apiKey, Database $db, Response $response): void
    {
        $result = $this->store($project, $user, $mode, $apiKey, $db)->overview($centerId, $before);
        $response->addHeader('Cache-Control', 'private, no-store')->json($result);
    }
}
