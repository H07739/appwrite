<?php

namespace Appwrite\Platform\Modules\Teams\Http\Domain\Dns;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Action;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;
use Utopia\Platform\Scope\HTTP;

abstract class OwnerAction extends Action
{
    use HTTP;

    protected function team(string $teamId, Document $project, Database $database, Authorization $authorization, bool $forUpdate = false): Document
    {
        if ($project->getId() !== 'console' || ! $authorization->hasRole('team:'.$teamId.'/owner')) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        $team = $database->getDocument('teams', $teamId, forUpdate: $forUpdate);
        if ($team->isEmpty()) {
            throw new Exception(Exception::TEAM_NOT_FOUND);
        }

        return $team;
    }
}
