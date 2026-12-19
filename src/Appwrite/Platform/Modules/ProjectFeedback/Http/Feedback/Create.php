<?php

namespace Appwrite\Platform\Modules\ProjectFeedback\Http\Feedback;

use Appwrite\Abuse\Limit;
use Appwrite\Auth\Key;
use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\ProjectFeedback\Inbox;
use Appwrite\Platform\Modules\Support\SupportRoster;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;
use Utopia\Validator\Range;
use Utopia\Validator\Text;

class Create extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'createProjectFeedback';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/project-feedback')
            ->desc('Submit feedback to the project')
            ->groups(['api', 'project-feedback'])
            ->label('scope', 'account')
            ->label('abuse', [
                Limit::attempts(['projectId', 'url', 'userId'], 5),
                Limit::attempts(['projectId', 'url', 'ip'], 50),
            ])
            ->param('rating', null, new Range(1, 5, Range::TYPE_INTEGER), 'Rating from 1 through 5.')
            ->param('comment', '', new Text(Inbox::COMMENT_LIMIT, 0), 'Optional plain text feedback.', true)
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('apiKey')
            ->inject('session')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(int $rating, string $comment, Document $project, User $user, string $mode, ?Key $apiKey, ?Document $session, Database $db, Response $response): void
    {
        $roles = $db->getAuthorization()->getRoles();
        if ($project->isEmpty() || $project->getId() === 'console' || $user->isEmpty() || $mode !== APP_MODE_DEFAULT
            || $apiKey !== null || ! in_array(User::ROLE_USERS, $roles, true) || $session === null || $session->isEmpty()
            || $session->getAttribute('provider') === SESSION_PROVIDER_ANONYMOUS
            || SupportRoster::isAgentAccount($user->getId())) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        $id = (new Inbox($db, (string) $project->getSequence()))->submit($rating, $comment);
        $response->addHeader('Cache-Control', 'private, no-store')->setStatusCode(201)->json(['id' => $id]);
    }
}
