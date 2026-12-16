<?php

namespace Appwrite\Network;

use Appwrite\Extend\Exception;
use Appwrite\Utopia\Database\Documents\User;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;
use Utopia\System\System;

final class SiteDomainDns
{
    public static function publish(Document $project, string $domain, User $user, Database $database, Authorization $authorization): bool
    {
        $teamId = $project->getAttribute('teamId', '');
        if ($teamId === '' || $user->isEmpty()) {
            return false;
        }

        $team = $authorization->skip(fn () => $database->getDocument('teams', $teamId));
        $name = self::relativeName($domain, OrganizationDomain::configured($team));
        if ($name === null || ! $authorization->skip(fn () => $user->isOwner($database, (string) $team->getSequence()))) {
            return false;
        }

        $provider = (new SpaceshipDnsConnection($database))->provider($team);
        if ($provider === null) {
            return false;
        }

        $record = self::target(
            $name,
            System::getEnv('_APP_DOMAIN_TARGET_A', ''),
            System::getEnv('_APP_DOMAIN_TARGET_AAAA', ''),
        );
        if ($record === null) {
            throw new Exception(Exception::RULE_VERIFICATION_FAILED, 'Configure a public IPv4 or IPv6 target in Appwrite to publish this domain in Spaceship.');
        }

        $provider->ensureAddress($record);

        return true;
    }

    public static function relativeName(string $domain, string $zone): ?string
    {
        $suffix = '.'.$zone;
        if ($zone === '' || ! str_ends_with($domain, $suffix)) {
            return null;
        }

        return substr($domain, 0, -strlen($suffix)) ?: null;
    }

    public static function target(string $name, string $ipv4, string $ipv6): ?array
    {
        foreach (explode(',', $ipv4) as $address) {
            $address = trim($address);
            if (filter_var($address, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_GLOBAL_RANGE)) {
                return ['type' => 'A', 'name' => $name, 'address' => $address, 'ttl' => 300];
            }
        }

        $ipv6 = trim($ipv6);
        if (filter_var($ipv6, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6 | FILTER_FLAG_GLOBAL_RANGE)) {
            return ['type' => 'AAAA', 'name' => $name, 'address' => $ipv6, 'ttl' => 300];
        }

        return null;
    }
}
