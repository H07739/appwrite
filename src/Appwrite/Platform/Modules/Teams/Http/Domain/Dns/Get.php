<?php

namespace Appwrite\Platform\Modules\Teams\Http\Domain\Dns;

use Appwrite\Extend\Exception;
use Appwrite\Network\OrganizationDomain;
use Appwrite\Network\SpaceshipDns;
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
        if ($offset < 0 || $offset > 2147483647) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Invalid DNS record offset.');
        }
        $available = SpaceshipDns::available($team, $authorization);
        $state = ['available' => $available];
        if ($available) {
            $zone = OrganizationDomain::configured($team);
            $state += [
                'zone' => $zone,
                'fields' => SpaceshipDns::FIELDS,
                'numberFields' => SpaceshipDns::NUMBER_FIELDS,
                ...(new SpaceshipDns($zone))->list($offset),
            ];
        }

        $response->addHeader('Cache-Control', 'private, no-store')->json($state);
    }
}
