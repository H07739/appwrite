<?php

namespace Appwrite\Platform\Modules\ProjectFeedback\Http\Feedback;

use Appwrite\Auth\Key;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Request;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Validator\Range;
use Utopia\Validator\Text;

class Delete extends Admin
{
    public static function getName(): string
    {
        return 'deleteProjectFeedback';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_DELETE)
            ->setHttpPath('/v1/project-feedback/:id')
            ->desc('Delete a feedback item')
            ->param('id', '', new Text(36), 'Feedback item ID.')
            ->param('revision', null, new Range(1, PHP_INT_MAX, Range::TYPE_INTEGER), 'The current feedback revision.');
        $this->adminRoute();
        $this->callback($this->action(...));
    }

    public function action(string $id, int $revision, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $db, Response $response): void
    {
        $this->inbox($project, $user, $mode, $apiKey, $session, $request, $db)->delete($id, $revision);
        $response->addHeader('Cache-Control', 'private, no-store')->noContent();
    }
}
