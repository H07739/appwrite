<?php

namespace Appwrite\Platform\Modules\Support\Http\Agents;

use Appwrite\Auth\Key;
use Appwrite\Auth\Validator\Phone;
use Appwrite\Extend\Exception;
use Appwrite\Hooks\Hooks;
use Appwrite\Platform\Modules\Support\SupportRoster;
use Appwrite\Platform\Modules\Support\SupportStore;
use Appwrite\Platform\Modules\Users\Base;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Auth\Hashes\Plaintext;
use Utopia\Auth\Proofs\Password;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Id;
use Utopia\Database\Query;
use Utopia\Emails\Validator\Email;
use Utopia\Platform\Scope\HTTP;
use Utopia\Validator\Nullable;
use Utopia\Validator\Text;

class Create extends Base
{
    use HTTP;

    public static function getName(): string
    {
        return 'createSupportAgent';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/support/agents')
            ->desc('Create a support-only account')
            ->groups(['api', 'support'])
            ->label('scope', 'project.write')
            ->label('audits.event', 'support.agent.create')
            ->label('audits.resource', 'support.agent/{response.id}')
            ->param('name', '', new Text(128), 'Agent display name.')
            ->param('centerId', '', new Text(36, 0), 'Optional legacy support center ID.', true)
            ->param('email', null, new Nullable(new Email), 'Email for OTP sign-in.', true)
            ->param('phone', null, new Nullable(new Phone), 'Phone number for OTP sign-in.', true)
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('apiKey')
            ->inject('dbForProject')
            ->inject('dbForPlatform')
            ->inject('hooks')
            ->inject('plan')
            ->inject('proofForPassword')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $name, string $centerId, ?string $email, ?string $phone, Document $project, User $user, string $mode, ?Key $apiKey, Database $dbForProject, Database $dbForPlatform, Hooks $hooks, array $plan, Password $proof, Response $response): void
    {
        SupportRoster::requireAdministrator($project, $user, $mode, $apiKey, $dbForPlatform);
        $name = trim($name);
        if ($name === '' || ($email === null && $phone === null)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a name and an email address or phone number.');
        }
        if ($centerId !== '') {
            $support = new SupportStore($dbForPlatform, (string) $project->getSequence(), $user, operator: true, canManage: true);
            $support->requireCenter($centerId);
        }
        SupportRoster::prepare($dbForPlatform);

        $id = SupportRoster::USER_PREFIX.Id::unique();
        $agent = $dbForProject->withTransaction(fn () => $this->createUser(
            new Plaintext, $id, $email, null, $phone, $name, $project, $dbForProject, $hooks, $plan, $proof
        ));
        try {
            $result = SupportRoster::register($dbForPlatform, $project, $agent, $centerId);
        } catch (\Throwable $error) {
            // A separate platform database holds the roster. Roll back an incomplete enrollment.
            $dbForProject->withTransaction(function () use ($dbForProject, $agent) {
                $dbForProject->deleteDocuments('targets', [Query::equal('userId', [$agent->getId()])]);
                $dbForProject->deleteDocument('users', $agent->getId());
            });
            throw $error;
        }

        $response->setStatusCode(Response::STATUS_CODE_CREATED)->addHeader('Cache-Control', 'private, no-store')->json($result);
    }
}
