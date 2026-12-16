<?php

namespace Appwrite\Auth;

use Utopia\Database\Document;
use Utopia\Locale\Locale;

final class PhoneLoginTemplate
{
    public const OTP = '{{otp}}';

    public static function key(string $locale): string
    {
        return 'sms.otpSession-'.$locale;
    }

    public static function defaultMessage(Locale $locale): string
    {
        return \str_replace('{{secret}}', self::OTP, $locale->getText('sms.verification.body', '{{secret}}'));
    }

    public static function forLocale(Document $project, Locale $locale): array
    {
        $templates = $project->getAttribute('templates', []);
        $message = $templates[self::key($locale->default)]['message'] ?? null;

        return [
            'locale' => $locale->default,
            'message' => $message ?? $templates[self::key($locale->fallback)]['message'] ?? self::defaultMessage($locale),
            'custom' => $message !== null,
        ];
    }

    public static function render(Document $project, Locale $locale, string $projectName, string $otp): string
    {
        return \strtr(self::forLocale($project, $locale)['message'], [self::OTP => $otp, '{{project}}' => $projectName]);
    }
}
