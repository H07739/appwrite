<?php

namespace Appwrite\Platform\Modules\Project\Http\Project\Templates\Sms;

use Appwrite\Auth\PhoneLoginTemplate;
use Appwrite\Extend\Exception;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Locale\Locale;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;
use Utopia\Validator\Text;
use Utopia\Validator\WhiteList;

class Update extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'updateProjectSmsTemplate';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(Action::HTTP_REQUEST_METHOD_PATCH)
            ->setHttpPath('/v1/project/templates/sms/:locale')
            ->desc('Update the phone sign-in template')
            ->groups(['api', 'project'])
            ->label('scope', 'templates.write')
            ->label('audits.event', 'project.smsTemplate.update')
            ->label('audits.resource', 'project/{project.$id}')
            ->param('locale', '', fn ($localeCodes) => new WhiteList($localeCodes), 'Template locale.', injections: ['localeCodes'])
            ->param('message', '', new Text(1024, 0), 'SMS content containing {{otp}}. Send an empty string to restore the default.')
            ->inject('project')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $locale, string $message, Document $project, Database $dbForPlatform, Response $response): void
    {
        if ($project->isEmpty() || $project->getId() === 'console') {
            throw new Exception(Exception::PROJECT_NOT_FOUND);
        }
        if ($message !== '' && ! \str_contains($message, PhoneLoginTemplate::OTP)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'The message must contain {{otp}}.');
        }

        $authorization = $dbForPlatform->getAuthorization();
        $project = $authorization->skip(fn () => $dbForPlatform->withTransaction(function () use ($dbForPlatform, $project, $locale, $message) {
            $current = $dbForPlatform->getDocument('projects', $project->getId(), forUpdate: true);
            if ($current->isEmpty()) {
                throw new Exception(Exception::PROJECT_NOT_FOUND);
            }
            $templates = $current->getAttribute('templates', []);
            $key = PhoneLoginTemplate::key($locale);
            if ($message === '') {
                unset($templates[$key]);
            } else {
                $templates[$key] = ['message' => $message];
            }

            return $dbForPlatform->updateDocument('projects', $project->getId(), new Document(['templates' => $templates]));
        }));
        $authorization->skip(fn () => $dbForPlatform->purgeCachedDocument('projects', $project->getId()));

        $translations = new Locale($locale);
        $translations->setFallback('en');
        $response->dynamic(new Document(PhoneLoginTemplate::forLocale($project, $translations)), Response::MODEL_ANY);
    }
}
