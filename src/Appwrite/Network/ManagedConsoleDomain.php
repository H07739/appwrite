<?php

namespace Appwrite\Network;

use RuntimeException;
use Utopia\System\System;

final class ManagedConsoleDomain
{
    public static function isValid(string $domain): bool
    {
        return preg_match('/\A(?=.{1,239}\z)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?\z/', $domain) === 1;
    }

    public static function team(): string
    {
        return System::getEnv('_APP_CONSOLE_DOMAIN_TEAM', '');
    }

    public static function desired(): array
    {
        return self::read('request');
    }

    public static function status(): array
    {
        return self::read('status');
    }

    public static function active(): string
    {
        if (self::team() === '') {
            return '';
        }

        $status = self::status();
        $request = self::desired();
        $domain = $request['domain'] ?? '';
        if (! is_string($domain) || $domain === '' || ($status['domain'] ?? '') !== $domain
            || ! in_array($status['state'] ?? '', ['active', 'renewing'], true)) {
            return '';
        }

        return $domain;
    }

    public static function describe(string $team, string $domain): array
    {
        if (self::team() === '' || self::team() !== $team) {
            return ['available' => false, 'state' => 'disabled'];
        }

        $request = self::desired();
        $status = self::status();
        if ($domain === '' || ($request['domain'] ?? '') !== $domain) {
            return ['available' => true, 'state' => 'disabled'];
        }

        return [
            'available' => true,
            'state' => ($status['revision'] ?? '') === ($request['revision'] ?? null)
                ? ($status['state'] ?? 'pending')
                : 'pending',
        ];
    }

    public static function request(string $domain): void
    {
        $temp = tempnam(APP_STORAGE_CONFIG, 'console-domain-');
        if ($temp === false) {
            throw new RuntimeException('Unable to queue the Console domain change.');
        }
        try {
            $body = json_encode(['domain' => $domain, 'revision' => bin2hex(random_bytes(12))], JSON_THROW_ON_ERROR);
            if (file_put_contents($temp, $body) !== strlen($body)
                || ! rename($temp, self::path('request'))) {
                throw new RuntimeException('Unable to queue the Console domain change.');
            }
        } finally {
            if (is_file($temp)) {
                unlink($temp);
            }
        }
    }

    private static function path(string $type): string
    {
        return APP_STORAGE_CONFIG.'/console-domain-'.$type.'.state';
    }

    private static function read(string $type): array
    {
        $path = self::path($type);

        $value = is_file($path) ? json_decode((string) file_get_contents($path), true) : null;

        return is_array($value) ? $value : [];
    }
}
