<?php

namespace Appwrite\Platform\Modules\Messaging\Http\ProviderDefaults;

use Appwrite\Messaging\ProviderDefaults;
use Appwrite\Utopia\Response;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

class Get extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'getMessagingProviderDefaults';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(Action::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/messaging/provider-defaults')
            ->desc('Get the default email and SMS providers for a project')
            ->groups(['api', 'messaging'])
            ->label('scope', 'project.read')
            ->inject('project')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(Document $project, Response $response): void
    {
        $response->dynamic(ProviderDefaults::ids($project), Response::MODEL_PREFERENCES);
    }
}
