<?php

namespace Appwrite\Platform\Modules\Teams\Http\Domain\Dns\Connection;

use Appwrite\Abuse\Limit;
use Appwrite\Network\SpaceshipDnsConnection;
use Appwrite\Platform\Modules\Teams\Http\Domain\Dns\OwnerAction;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;
use Utopia\Database\Validator\UID;

class Get extends OwnerAction
{
    public static function getName(): string
    {
        return 'getOrganizationDnsConnection';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/teams/:teamId/domain/dns/connection')
            ->desc('Get the DNS provider connection status')
            ->groups(['api', 'teams'])
            ->label('scope', 'teams.read')
            ->label('docs', false)
            ->label('abuse', [Limit::attempts(['projectId', 'userId', 'url'], 30, seconds: 60)])
            ->param('teamId', '', new UID, 'Organization ID.')
            ->inject('project')->inject('dbForProject')->inject('response')->inject('authorization')
            ->callback($this->action(...));
    }

    public function action(string $teamId, Document $project, Database $dbForProject, Response $response, Authorization $authorization): void
    {
        $team = $this->team($teamId, $project, $dbForProject, $authorization);
        $response->addHeader('Cache-Control', 'private, no-store')->json((new SpaceshipDnsConnection($dbForProject))->describe($team));
    }
}
