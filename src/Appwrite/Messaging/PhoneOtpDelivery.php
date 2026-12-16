<?php

namespace Appwrite\Messaging;

use Utopia\Cache\Cache;
use Utopia\Database\Document;

final class PhoneOtpDelivery
{
    private static function key(Document $project, string $tokenId): string
    {
        return 'support-phone-otp:' . $project->getSequence() . ':' . $tokenId;
    }

    public static function set(Cache $cache, Document $project, string $tokenId, string $status): void
    {
        try {
            $cache->save(self::key($project, $tokenId), $status, ttl: TOKEN_EXPIRATION_OTP);
        } catch (\Throwable) {
            // Delivery still runs when status reporting is unavailable.
        }
    }

    public static function get(Cache $cache, Document $project, string $tokenId): string
    {
        try {
            $status = $cache->load(self::key($project, $tokenId), TOKEN_EXPIRATION_OTP);

            return is_string($status) ? $status : 'unknown';
        } catch (\Throwable) {
            return 'unknown';
        }
    }
}
