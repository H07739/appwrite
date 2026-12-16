<?php

namespace Appwrite\Network;

use Appwrite\Network\Validator\DNS;
use Utopia\Database\Document;
use Utopia\DNS\Message\Record;
use Utopia\System\System;
use Utopia\Validator\Domain;

final class OrganizationDomain
{
    public const string PREFERENCE = 'appwriteOrganizationDomain';

    public static function isValid(string $domain): bool
    {
        return \strlen($domain) <= 239 && (new Domain)->isValid($domain);
    }

    public static function configured(Document $team): string
    {
        $domain = $team->getAttribute('prefs', [])[self::PREFERENCE] ?? '';

        return \is_string($domain) && self::isValid($domain) ? $domain : '';
    }

    /** @return array{domain: string, recordName: string, recordValue: string} */
    public static function describe(Document $team): array
    {
        $domain = self::configured($team);

        return [
            'domain' => $domain,
            'recordName' => $domain === '' ? '' : '_appwrite-org.'.$domain,
            'recordValue' => 'appwrite-organization='.\hash('sha256', $team->getId().':'.$team->getSequence().':'.$team->getCreatedAt()),
        ];
    }

    public static function verify(Document $team): bool
    {
        $proof = self::describe($team);
        if ($proof['domain'] === '') {
            return false;
        }

        $servers = \array_values(\array_filter(\array_map('trim', \explode(',', System::getEnv('_APP_DNS', '8.8.8.8')))));

        return new DNS($proof['recordValue'], Record::TYPE_TXT, $servers)->isValid($proof['recordName']);
    }
}
