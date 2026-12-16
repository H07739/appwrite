<?php

namespace Appwrite\Platform\Modules\Teams\Http\Domain\Dns\Connection;

use Appwrite\Abuse\Limit;
use Appwrite\Extend\Exception;
use Appwrite\Network\OrganizationDomain;
use Appwrite\Network\SpaceshipDns;
use Appwrite\Network\SpaceshipDnsConnection;
use Appwrite\Platform\Modules\Teams\Http\Domain\Dns\OwnerAction;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;
use Utopia\Database\Validator\UID;
use Utopia\Validator\Text;
use Utopia\Validator\WhiteList;

class Update extends OwnerAction
{
    public static function getName(): string
    {
        return 'updateOrganizationDnsConnection';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_PATCH)
            ->setHttpPath('/v1/teams/:teamId/domain/dns/connection')
            ->desc('Connect or disconnect the Spaceship DNS provider')
            ->groups(['api', 'teams'])
            ->label('scope', 'teams.write')
            ->label('docs', false)
            ->label('audits.event', 'team.update')
            ->label('audits.resource', 'team/{request.teamId}')
            ->label('abuse', [Limit::attempts(['projectId', 'userId', 'url'], 10, seconds: 60)])
            ->param('teamId', '', new UID, 'Organization ID.')
            ->param('operation', '', new WhiteList(['connect', 'disconnect'], true), 'Connection operation.')
            ->param('zone', '', new Text(239, 0), 'Expected organization domain.', true)
            ->param('key', '', new Text(512, 0), 'Spaceship API key.', true)
            ->param('secret', '', new Text(512, 0), 'Spaceship API secret.', true)
            ->inject('project')->inject('dbForProject')->inject('response')->inject('authorization')
            ->callback($this->action(...));
    }

    public function action(string $teamId, string $operation, string $zone, #[\SensitiveParameter] string $key, #[\SensitiveParameter] string $secret, Document $project, Database $dbForProject, Response $response, Authorization $authorization): void
    {
        $team = $this->team($teamId, $project, $dbForProject, $authorization);
        $connection = new SpaceshipDnsConnection($dbForProject);

        if ($operation === 'disconnect') {
            $connection->remove($team);
            $response->noContent();

            return;
        }

        if (! SpaceshipDnsConnection::canConfigure()) {
            throw new Exception(Exception::GENERAL_BAD_REQUEST, 'DNS connections need a secure Appwrite encryption key.');
        }

        if ($zone === '' || $zone !== OrganizationDomain::configured($team) || $connection->describe($team)['managedByServer']) {
            throw new Exception(Exception::GENERAL_BAD_REQUEST, 'Save an organization domain that is not already managed by the server.');
        }

        $key = trim($key);
        $secret = trim($secret);
        if (! preg_match('/\A[\x21-\x7e]{1,512}\z/', $key) || ! preg_match('/\A[\x21-\x7e]{1,512}\z/', $secret)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a valid Spaceship API key and secret.');
        }

        // Verify access without changing any records before saving the credential pair.
        (new SpaceshipDns($zone, $key, $secret))->list(0);

        $dbForProject->withTransaction(function () use ($teamId, $zone, $key, $secret, $project, $dbForProject, $authorization, $connection): void {
            $current = $this->team($teamId, $project, $dbForProject, $authorization, forUpdate: true);
            if (OrganizationDomain::configured($current) !== $zone) {
                throw new Exception(Exception::GENERAL_RESOURCE_LOCKED, 'The organization domain changed. Reopen the connection form.');
            }

            $connection->save($current, $zone, $key, $secret);
        });

        $response->noContent();
    }
}
