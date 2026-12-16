<?php

namespace Appwrite\Messaging;

use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Query;
use Utopia\System\System;

final class WhatsAppPhoneLogin
{
    public static function isConfigured(Document $project): bool
    {
        $projectId = $project->getId();

        return $projectId !== ''
            && $projectId !== 'console'
            && $projectId === System::getEnv('_APP_WHATSAPP_WEB_PROJECT_ID', '')
            && System::getEnv('_APP_WHATSAPP_WEB_PHONE_AUTH', 'disabled') === 'enabled';
    }

    public static function provider(Document $project, Database $dbForProject): ?Document
    {
        if (! self::isConfigured($project)) {
            return null;
        }

        $token = System::getEnv('_APP_WHATSAPP_WEB_TOKEN', '');
        if (! \preg_match('/^[a-f0-9]{64}$/D', $token)) {
            return null;
        }

        $providers = $dbForProject->getAuthorization()->skip(fn () => $dbForProject->find('providers', [
            Query::equal('provider', ['whatsapp-web']),
            Query::equal('type', [MESSAGE_TYPE_SMS]),
            Query::equal('enabled', [true]),
        ]));

        foreach ($providers as $provider) {
            $credential = $provider->getAttribute('credentials', [])['authToken'] ?? '';
            if (\is_string($credential) && \hash_equals($token, $credential)) {
                return $provider;
            }
        }

        return null;
    }
}
