<?php

namespace Appwrite\Auth;

use Appwrite\Abuse\Limit;
use Utopia\Database\Document;

final class PhoneOtpRateLimits
{
    public const KEY = 'phoneOtpRateLimits';

    public const DEFAULT_LIMIT = 10;

    public const MAX_PER_NUMBER = 100;

    public const MAX_PER_IP = 1000;

    /** @return array{perNumber: int, perIp: int}|null */
    public static function configured(Document $project): ?array
    {
        $limits = $project->getAttribute('auths', [])[self::KEY] ?? null;

        return is_array($limits)
            ? [
                'perNumber' => (int) ($limits['perNumber'] ?? self::DEFAULT_LIMIT),
                'perIp' => (int) ($limits['perIp'] ?? self::DEFAULT_LIMIT),
            ]
            : null;
    }

    public static function settings(Document $project): Document
    {
        $limits = self::configured($project);
        $default = self::DEFAULT_LIMIT * Limit::projectMultiplier($project);

        return new Document([
            'perNumber' => $limits['perNumber'] ?? $default,
            'perIp' => $limits['perIp'] ?? $default,
            'custom' => $limits !== null,
            'maxPerNumber' => self::MAX_PER_NUMBER,
            'maxPerIp' => self::MAX_PER_IP,
        ]);
    }

    /** @param array{perNumber: int, perIp: int}|null $limits
     * @return list<Limit>
     */
    public static function attempts(?array $limits = null): array
    {
        return [
            Limit::attempts(['projectId', 'url', 'param.phone'], $limits['perNumber'] ?? self::DEFAULT_LIMIT),
            Limit::attempts(
                $limits === null ? ['url', 'ip'] : ['projectId', 'url', 'ip'],
                $limits['perIp'] ?? self::DEFAULT_LIMIT,
            ),
        ];
    }
}
