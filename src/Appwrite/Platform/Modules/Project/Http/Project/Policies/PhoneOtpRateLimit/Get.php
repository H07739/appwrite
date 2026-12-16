<?php

namespace Appwrite\Platform\Modules\Project\Http\Project\Policies\PhoneOtpRateLimit;

use Appwrite\Auth\PhoneOtpRateLimits;
use Appwrite\Extend\Exception;
use Appwrite\Utopia\Response;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

class Get extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'getProjectPhoneOtpRateLimit';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/project/auth/phone-otp-rate-limit')
            ->desc('Get the project limits for requesting phone sign-in codes')
            ->groups(['api', 'project'])
            ->label('scope', ['policies.read', 'project.policies.read'])
            ->inject('project')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(Document $project, Response $response): void
    {
        if ($project->isEmpty() || $project->getId() === 'console') {
            throw new Exception(Exception::PROJECT_NOT_FOUND);
        }

        $response->dynamic(PhoneOtpRateLimits::settings($project), Response::MODEL_ANY);
    }
}
