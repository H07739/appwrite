<?php

namespace Appwrite\Vcs;

use Appwrite\Auth\EncryptionKey;
use Appwrite\Network\ManagedConsoleDomain;
use Appwrite\Utopia\Database\Documents\User;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\NotFound;
use Utopia\System\System;

final class GitHubSettings
{
    public const array KEYS = ['appName', 'appId', 'clientId', 'clientSecret', 'privateKey', 'webhookSecret'];
    private const string COLLECTION = 'vcsSettings';
    private const string DOCUMENT = 'github';

    public function __construct(private readonly Database $db)
    {
    }

    public function load(): array
    {
        try {
            $settings = $this->db->getAuthorization()->skip(fn () => $this->db->getDocument(self::COLLECTION, self::DOCUMENT));

            return $settings->getAttribute('credentials', []);
        } catch (NotFound) {
            // A worker can boot before the API has provisioned the platform schema.
            return [];
        }
    }

    public function save(array $credentials): void
    {
        $this->db->getAuthorization()->skip(fn () => $this->db->createDocument(self::COLLECTION, new Document([
            '$id' => self::DOCUMENT,
            'credentials' => $credentials,
        ])));
    }

    public function canConfigure(User $user): bool
    {
        if ($user->isEmpty() || System::getEnv('_APP_EDITION', 'self-hosted') !== 'self-hosted'
            || EncryptionKey::isInsecure(EncryptionKey::current())) {
            return false;
        }

        $operatorTeam = ManagedConsoleDomain::team();
        if ($operatorTeam !== '') {
            return $this->db->getAuthorization()->skip(function () use ($operatorTeam, $user) {
                $team = $this->db->getDocument('teams', $operatorTeam);
                return !$team->isEmpty() && $user->isOwner($this->db, (string) $team->getSequence());
            });
        }

        // With root-only signup, the first Console account is the bootstrap administrator.
        // Check its immutable sequence rather than granting access to the next user after deletion.
        return System::getEnv('_APP_CONSOLE_WHITELIST_ROOT', 'enabled') === 'enabled'
            && (string) $user->getSequence() === '1';
    }

    /** @return list<string> */
    public static function stateKeys(): array
    {
        return array_map(
            static fn (string $key) => hash_hmac('sha256', 'github-app-manifest', $key),
            array_filter(EncryptionKey::accepted(), static fn (string $key) => !EncryptionKey::isInsecure($key))
        );
    }

    public static function consoleUrl(array $platform): ?string
    {
        $url = parse_url($platform['consoleUrl'] ?? '');
        if (!$url || ($url['scheme'] ?? '') !== 'https' || empty($url['host'])
            || isset($url['user']) || isset($url['pass'])) {
            return null;
        }

        return 'https://' . $url['host'] . (isset($url['port']) ? ':' . $url['port'] : '');
    }

    public static function manifest(string $consoleUrl): array
    {
        return [
            'name' => 'Appwrite Deploy ' . bin2hex(random_bytes(4)),
            'url' => $consoleUrl,
            'redirect_url' => $consoleUrl . '/v1/vcs/github/setup/callback',
            'hook_attributes' => ['url' => $consoleUrl . '/v1/vcs/github/events', 'active' => true],
            'callback_urls' => [$consoleUrl . '/v1/vcs/github/callback'],
            'request_oauth_on_install' => true,
            'public' => false,
            'default_events' => ['push', 'pull_request'],
            'default_permissions' => [
                'contents' => 'read',
                'metadata' => 'read',
                'pull_requests' => 'write',
                'checks' => 'write',
                'statuses' => 'write',
                'emails' => 'read',
            ],
        ];
    }
}
