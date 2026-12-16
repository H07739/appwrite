<?php

namespace Appwrite\Platform\Modules\Teams\Http\Domain\Dns;

use Appwrite\Network\OrganizationDomain;
use Appwrite\Network\SpaceshipDns;
use Appwrite\Network\SpaceshipDnsConnection;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;

class Get extends Records
{
    public static function getName(): string
    {
        return 'getOrganizationDnsRecords';
    }

    public function __construct()
    {
        $this->configure(false);
        $this->callback($this->action(...));
    }

    public function action(string $teamId, int $offset, Document $project, Database $dbForProject, Response $response, Authorization $authorization): void
    {
        $team = $this->team($teamId, $project, $dbForProject, $authorization);
        $provider = (new SpaceshipDnsConnection($dbForProject))->provider($team);
        $state = ['available' => $provider !== null];
        if ($provider !== null) {
            $zone = OrganizationDomain::configured($team);
            $state += [
                'zone' => $zone,
                'fields' => SpaceshipDns::FIELDS,
                'numberFields' => SpaceshipDns::NUMBER_FIELDS,
                ...$provider->list($offset),
            ];
        }

        $response->addHeader('Cache-Control', 'private, no-store')->json($state);
    }
}
