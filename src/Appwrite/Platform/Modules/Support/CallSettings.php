<?php

namespace Appwrite\Platform\Modules\Support;

use Appwrite\Auth\EncryptionKey;
use Appwrite\Extend\Exception;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\NotFound;
use Utopia\System\System;

final class CallSettings
{
    private const string COLLECTION = 'supportCallSettings';

    private const string DEFAULT_STUN = 'stun:stun.l.google.com:19302';

    public function __construct(private readonly Database $database, private readonly string $project) {}

    private function load(): array
    {
        try {
            return $this->database->getAuthorization()->skip(
                fn () => $this->database->getDocument(self::COLLECTION, $this->project)->getAttribute('settings', [])
            );
        } catch (NotFound) {
            return [];
        }
    }

    public function describe(): array
    {
        $settings = $this->effective();

        return [
            'stunUrl' => $settings['stunUrl'],
            'turnUrl' => $settings['turnUrl'],
            'hasTurnSecret' => $settings['secret'] !== '',
        ];
    }

    private function effective(): array
    {
        return $this->load() ?: [
            'stunUrl' => System::getEnv('_APP_SUPPORT_STUN_URL', '') ?: self::DEFAULT_STUN,
            'turnUrl' => System::getEnv('_APP_SUPPORT_TURN_URL', ''),
            'secret' => System::getEnv('_APP_SUPPORT_TURN_SECRET', ''),
        ];
    }

    public function save(string $stunUrl, string $turnUrl, #[\SensitiveParameter] string $secret): void
    {
        if (EncryptionKey::isInsecure(EncryptionKey::current())) {
            throw new Exception(Exception::GENERAL_BAD_REQUEST, 'Configure a secure server encryption key before saving call settings.');
        }

        $stunUrl = trim($stunUrl) ?: self::DEFAULT_STUN;
        $turnUrl = trim($turnUrl);
        if (! self::validUrl($stunUrl, false) || ($turnUrl !== '' && ! self::validUrl($turnUrl, true))) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter valid WebRTC STUN and TURN server URLs.');
        }

        $this->database->getAuthorization()->skip(fn () => $this->database->withTransaction(function () use ($stunUrl, $turnUrl, $secret) {
            // Read the saved URL under lock before retaining an existing secret.
            $stored = $this->database->getDocument(self::COLLECTION, $this->project, forUpdate: true)->getAttribute('settings', []);
            $previousUrl = $stored['turnUrl'] ?? System::getEnv('_APP_SUPPORT_TURN_URL', '');
            $previousSecret = $stored['secret'] ?? System::getEnv('_APP_SUPPORT_TURN_SECRET', '');
            $effectiveSecret = $turnUrl === '' ? '' : ($secret !== '' ? $secret : ($previousUrl === $turnUrl ? $previousSecret : ''));

            if ($turnUrl !== '' && $effectiveSecret === '') {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter the shared secret for the TURN server.');
            }

            $this->database->upsertDocument(self::COLLECTION, new Document([
                '$id' => $this->project,
                'settings' => ['stunUrl' => $stunUrl, 'turnUrl' => $turnUrl, 'secret' => $effectiveSecret],
            ]));
        }));
    }

    public static function forget(Database $db, string $project): void
    {
        try {
            $db->getAuthorization()->skip(fn () => $db->deleteDocument(self::COLLECTION, $project));
        } catch (NotFound) {
            // Upgrades provision the collection on API startup.
        }
    }

    public function iceServers(string $actor): array
    {
        $settings = $this->effective();
        $servers = [['urls' => $settings['stunUrl']]];
        if ($settings['turnUrl'] !== '' && $settings['secret'] !== '') {
            $username = (time() + 3600).':'.$this->project.':'.$actor;
            $servers[] = [
                'urls' => $settings['turnUrl'],
                'username' => $username,
                'credential' => base64_encode(hash_hmac('sha1', $username, $settings['secret'], true)),
            ];
        }

        return $servers;
    }

    private static function validUrl(string $url, bool $turn): bool
    {
        $schemes = $turn ? 'turns?' : 'stuns?';
        $transport = $turn ? '(?:\?transport=(?:udp|tcp))?' : '';
        if (! preg_match('/\A'.$schemes.':(\[[\da-f:.]+\]|[a-z0-9.-]+)(?::(\d{1,5}))?'.$transport.'\z/i', $url, $parts)) {
            return false;
        }

        $host = $parts[1];
        $port = $parts[2] ?? null;
        $validHost = str_starts_with($host, '[')
            ? filter_var(trim($host, '[]'), FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) !== false
            : filter_var($host, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME) !== false;

        return $validHost && ($port === null || ((int) $port >= 1 && (int) $port <= 65535));
    }
}
