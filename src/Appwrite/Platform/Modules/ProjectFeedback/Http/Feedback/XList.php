<?php

namespace Appwrite\Platform\Modules\ProjectFeedback\Http\Feedback;

use Appwrite\Auth\Key;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Request;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Validator\Text;

class XList extends Admin
{
    public static function getName(): string
    {
        return 'listProjectFeedback';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/project-feedback')
            ->desc('List feedback for the current project')
            ->param('cursor', '', new Text(36, 0), 'The last feedback item ID from the previous page.', true);
        $this->adminRoute();
        $this->callback($this->action(...));
    }

    public function action(string $cursor, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $db, Response $response): void
    {
        $inbox = $this->inbox($project, $user, $mode, $apiKey, $session, $request, $db);
        $response->addHeader('Cache-Control', 'private, no-store')->json($inbox->list($cursor));
    }
}
