<?php

namespace Appwrite\Platform\Modules\ProjectFeedback\Http\Feedback;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\ProjectFeedback\Inbox;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Request;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Validator\Range;
use Utopia\Validator\Text;
use Utopia\Validator\WhiteList;

class Update extends Admin
{
    public static function getName(): string
    {
        return 'updateProjectFeedback';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_PUT)
            ->setHttpPath('/v1/project-feedback/:id')
            ->desc('Update the status of feedback')
            ->param('id', '', new Text(36), 'Feedback item ID.')
            ->param('status', '', new WhiteList(Inbox::STATUSES, true), 'New feedback status.')
            ->param('revision', null, new Range(1, PHP_INT_MAX, Range::TYPE_INTEGER), 'The current feedback revision.');
        $this->adminRoute();
        $this->callback($this->action(...));
    }

    public function action(string $id, string $status, int $revision, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $db, Response $response): void
    {
        $inbox = $this->inbox($project, $user, $mode, $apiKey, $session, $request, $db);
        $response->addHeader('Cache-Control', 'private, no-store')->json($inbox->update($id, $status, $revision));
    }
}
