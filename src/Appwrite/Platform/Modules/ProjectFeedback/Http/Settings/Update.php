<?php

namespace Appwrite\Platform\Modules\ProjectFeedback\Http\Settings;

use Appwrite\Auth\Key;
use Appwrite\Platform\Modules\ProjectFeedback\Http\Feedback\Admin;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Request;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Validator\Boolean;
use Utopia\Validator\Range;

class Update extends Admin
{
    public static function getName(): string
    {
        return 'updateProjectFeedbackSettings';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_PUT)
            ->setHttpPath('/v1/project-feedback/settings')
            ->desc('Enable or disable feedback collection for the project')
            ->param('enabled', null, new Boolean(), 'Allow signed-in project users to submit feedback.')
            ->param('revision', null, new Range(0, PHP_INT_MAX, Range::TYPE_INTEGER), 'The current feedback settings revision.');
        $this->adminRoute();
        $this->callback($this->action(...));
    }

    public function action(bool $enabled, int $revision, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Request $request, Database $db, Response $response): void
    {
        $inbox = $this->inbox($project, $user, $mode, $apiKey, $session, $request, $db);
        $response->addHeader('Cache-Control', 'private, no-store')->json($inbox->updateSettings($enabled, $revision));
    }
}
