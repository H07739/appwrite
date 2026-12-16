<?php

namespace Appwrite\Platform\Modules\Project\Http\Project\Policies\PhoneOtpRateLimit;

use Appwrite\Auth\PhoneOtpRateLimits;
use Appwrite\Extend\Exception;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;
use Utopia\Validator\Boolean;
use Utopia\Validator\Nullable;
use Utopia\Validator\Range;

class Update extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'updateProjectPhoneOtpRateLimit';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(self::HTTP_REQUEST_METHOD_PATCH)
            ->setHttpPath('/v1/project/auth/phone-otp-rate-limit')
            ->desc('Update the project limits for requesting phone sign-in codes')
            ->groups(['api', 'project'])
            ->label('scope', ['policies.write', 'project.policies.write'])
            ->label('audits.event', 'project.phoneOtpRateLimit.update')
            ->label('audits.resource', 'project/{project.$id}')
            ->param('perNumber', null, new Nullable(new Range(1, PhoneOtpRateLimits::MAX_PER_NUMBER)), 'Hourly requests per phone number.', true)
            ->param('perIp', null, new Nullable(new Range(1, PhoneOtpRateLimits::MAX_PER_IP)), 'Hourly requests per IP address.', true)
            ->param('reset', false, new Boolean, 'Restore the standard rate limits.', true)
            ->inject('project')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(?int $perNumber, ?int $perIp, bool $reset, Document $project, Database $dbForPlatform, Response $response): void
    {
        if ($project->isEmpty() || $project->getId() === 'console') {
            throw new Exception(Exception::PROJECT_NOT_FOUND);
        }

        $authorization = $dbForPlatform->getAuthorization();
        $project = $authorization->skip(fn () => $dbForPlatform->withTransaction(function () use ($dbForPlatform, $project, $perNumber, $perIp, $reset) {
            $current = $dbForPlatform->getDocument('projects', $project->getId(), forUpdate: true);
            if ($current->isEmpty()) {
                throw new Exception(Exception::PROJECT_NOT_FOUND);
            }

            $auths = $current->getAttribute('auths', []);
            if ($reset) {
                unset($auths[PhoneOtpRateLimits::KEY]);
            } elseif ($perNumber !== null || $perIp !== null) {
                $limits = PhoneOtpRateLimits::configured($current);
                $auths[PhoneOtpRateLimits::KEY] = [
                    'perNumber' => $perNumber ?? $limits['perNumber'] ?? PhoneOtpRateLimits::DEFAULT_LIMIT,
                    'perIp' => $perIp ?? $limits['perIp'] ?? PhoneOtpRateLimits::DEFAULT_LIMIT,
                ];
            } else {
                return $current;
            }

            return $dbForPlatform->updateDocument('projects', $project->getId(), new Document(['auths' => $auths]));
        }));
        $authorization->skip(fn () => $dbForPlatform->purgeCachedDocument('projects', $project->getId()));

        $response->dynamic(PhoneOtpRateLimits::settings($project), Response::MODEL_ANY);
    }
}
