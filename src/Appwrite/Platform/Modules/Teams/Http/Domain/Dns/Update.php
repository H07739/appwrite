<?php

namespace Appwrite\Platform\Modules\Teams\Http\Domain\Dns;

use Appwrite\Extend\Exception;
use Appwrite\Network\OrganizationDomain;
use Appwrite\Network\SpaceshipDns;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;

class Update extends Records
{
    public static function getName(): string
    {
        return 'updateOrganizationDnsRecord';
    }

    public function __construct()
    {
        $this->configure(true);
        $this->label('audits.event', 'team.update')
            ->label('audits.resource', 'team/{request.teamId}')
            ->callback($this->action(...));
    }

    public function action(string $teamId, string $operation, array $record, array $previous, Document $project, Database $dbForProject, Response $response, Authorization $authorization): void
    {
        $team = $this->team($teamId, $project, $dbForProject, $authorization);
        if (! SpaceshipDns::available($team, $authorization)) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        $provider = new SpaceshipDns(OrganizationDomain::configured($team));
        match ($operation) {
            'save' => $provider->save($record),
            'replace' => $provider->replace($previous, $record),
            'delete' => $provider->delete($record),
            default => throw new Exception(Exception::GENERAL_ARGUMENT_INVALID),
        };

        $response->noContent();
    }
}
