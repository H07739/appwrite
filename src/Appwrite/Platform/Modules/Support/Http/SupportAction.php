<?php

namespace Appwrite\Platform\Modules\Support\Http;

use Appwrite\Abuse\Limit;
use Appwrite\Auth\Key;
use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\Support\SupportRoster;
use Appwrite\Platform\Modules\Support\SupportStore;
use Appwrite\Utopia\Database\Documents\User;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

abstract class SupportAction extends Action
{
    use HTTP;

    protected function supportRoute(bool $write = false): void
    {
        $this->groups(['api', 'support'])
            ->label('scope', 'account')
            ->label('abuse.enforce', true)
            ->label('support.account', true)
            ->label('abuse', [Limit::attempts(['projectId', 'userId', 'url'], $write ? 60 : 180, seconds: 60)]);
    }

    protected function supportResources(callable $action): void
    {
        $this->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('apiKey')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($action);
    }

    protected function store(Document $project, User $user, string $mode, ?Key $apiKey, Database $db): SupportStore
    {
        if ($project->isEmpty() || $project->getId() === 'console' || $user->isEmpty() || $apiKey !== null) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        $operator = $mode === APP_MODE_ADMIN;
        if ($operator && ! $user->isPrivileged($db->getAuthorization()->getRoles())) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        $employee = $operator ? null : SupportRoster::active($db, $project, $user);
        if (! $operator && SupportRoster::isAgentAccount($user->getId()) && $employee === null) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        return new SupportStore(
            $db,
            (string) $project->getSequence(),
            $user,
            $operator || $employee !== null,
            SupportRoster::isAdministrator($mode, $db->getAuthorization()->getRoles()),
            $employee?->getAttribute('centerId', '') ?? '',
        );
    }
}
