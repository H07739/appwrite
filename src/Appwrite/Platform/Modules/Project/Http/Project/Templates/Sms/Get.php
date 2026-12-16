<?php

namespace Appwrite\Platform\Modules\Project\Http\Project\Templates\Sms;

use Appwrite\Auth\PhoneLoginTemplate;
use Appwrite\Utopia\Response;
use Utopia\Database\Document;
use Utopia\Locale\Locale;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;
use Utopia\Validator\WhiteList;

class Get extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'getProjectSmsTemplate';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(Action::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/project/templates/sms/:locale')
            ->desc('Get the phone sign-in template')
            ->groups(['api', 'project'])
            ->label('scope', 'templates.read')
            ->param('locale', '', fn ($localeCodes) => new WhiteList($localeCodes), 'Template locale.', injections: ['localeCodes'])
            ->inject('project')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $locale, Document $project, Response $response): void
    {
        $translations = new Locale($locale);
        $translations->setFallback('en');

        $response->dynamic(new Document(PhoneLoginTemplate::forLocale($project, $translations)), Response::MODEL_ANY);
    }
}
