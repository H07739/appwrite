<?php

namespace Appwrite\Network;

use Appwrite\Auth\EncryptionKey;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\NotFound;
use Utopia\System\System;

final class SpaceshipDnsConnection
{
    private const string COLLECTION = 'dnsConnections';

    public function __construct(private readonly Database $database) {}

    public static function canConfigure(): bool
    {
        return System::getEnv('_APP_EDITION', 'self-hosted') === 'self-hosted'
            && ! EncryptionKey::isInsecure(EncryptionKey::current());
    }

    public function describe(Document $team): array
    {
        $zone = OrganizationDomain::configured($team);
        $saved = $this->load($team);

        return [
            'zone' => $zone,
            'managedByServer' => $this->environment($team) !== null,
            'connected' => $zone !== '' && ($saved['zone'] ?? null) === $zone,
            'hasStoredConnection' => $saved !== [],
            'canConfigure' => self::canConfigure(),
        ];
    }

    public function provider(Document $team): ?SpaceshipDns
    {
        $zone = OrganizationDomain::configured($team);
        if ($zone === '') {
            return null;
        }

        $credentials = $this->environment($team) ?? $this->load($team);
        if (($credentials['zone'] ?? null) !== $zone) {
            return null;
        }

        return new SpaceshipDns($zone, $credentials['key'], $credentials['secret']);
    }

    public function save(Document $team, string $zone, #[\SensitiveParameter] string $key, #[\SensitiveParameter] string $secret): void
    {
        $this->database->getAuthorization()->skip(fn () => $this->database->upsertDocument(self::COLLECTION, new Document([
            '$id' => $this->id($team),
            'credentials' => ['zone' => $zone, 'key' => $key, 'secret' => $secret],
        ])));
    }

    public function remove(Document $team): void
    {
        try {
            $this->database->getAuthorization()->skip(fn () => $this->database->deleteDocument(self::COLLECTION, $this->id($team)));
        } catch (NotFound) {
            // A worker can start before the API creates this collection.
        }
    }

    private function load(Document $team): array
    {
        try {
            return $this->database->getAuthorization()->skip(fn () => $this->database->getDocument(self::COLLECTION, $this->id($team)))
                ->getAttribute('credentials', []);
        } catch (NotFound) {
            return [];
        }
    }

    private function environment(Document $team): ?array
    {
        $zone = OrganizationDomain::configured($team);
        $key = System::getEnv('_APP_DNS_SPACESHIP_KEY', '');
        $secret = System::getEnv('_APP_DNS_SPACESHIP_SECRET', '');

        if ($zone === '' || $zone !== System::getEnv('_APP_DNS_SPACESHIP_ZONE', '')
            || $team->getId() !== System::getEnv('_APP_DNS_SPACESHIP_TEAM', '')
            || $key === '' || $secret === '') {
            return null;
        }

        return ['zone' => $zone, 'key' => $key, 'secret' => $secret];
    }

    private function id(Document $team): string
    {
        return substr(hash('sha256', $team->getId().':'.$team->getSequence()), 0, 32);
    }
}
