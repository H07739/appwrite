<?php

namespace Appwrite\Platform\Modules\Teams\Http\Domain\Dns;

use Appwrite\Abuse\Limit;
use Appwrite\Extend\Exception;
use Appwrite\Platform\Action;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;
use Utopia\Database\Validator\UID;
use Utopia\Platform\Scope\HTTP;
use Utopia\Validator\JSON\ObjectValidator as JSONObject;
use Utopia\Validator\Range;
use Utopia\Validator\WhiteList;

abstract class Records extends Action
{
    use HTTP;

    protected function configure(bool $write): void
    {
        $this->setHttpMethod($write ? Action::HTTP_REQUEST_METHOD_PATCH : Action::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/teams/:teamId/domain/dns')
            ->desc($write ? 'Save or delete an organization DNS record' : 'List organization DNS records')
            ->groups(['api', 'teams'])
            ->label('scope', $write ? 'teams.write' : 'teams.read')
            ->label('docs', false)
            ->label('abuse', [Limit::attempts(['projectId', 'userId', 'url'], 30, seconds: 60)])
            ->param('teamId', '', new UID, 'Organization ID.');

        if ($write) {
            $this->param('operation', '', new WhiteList(['save', 'replace', 'delete'], true), 'DNS record operation.')
                ->param('record', [], new JSONObject, 'DNS record in Spaceship format.')
                ->param('previous', [], new JSONObject, 'Previous record for replacement.', true);
        } else {
            $this->param('offset', 0, new Range(0, 2_147_483_647), 'Record offset.', true);
        }

        $this->inject('project')->inject('dbForProject')->inject('response')->inject('authorization');
    }

    protected function team(string $teamId, Document $project, Database $dbForProject, Authorization $authorization): Document
    {
        if ($project->getId() !== 'console' || ! $authorization->hasRole('team:'.$teamId.'/owner')) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        $team = $dbForProject->getDocument('teams', $teamId);
        if ($team->isEmpty()) {
            throw new Exception(Exception::TEAM_NOT_FOUND);
        }

        return $team;
    }
}
