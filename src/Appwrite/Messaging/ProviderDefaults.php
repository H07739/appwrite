<?php

namespace Appwrite\Messaging;

use Utopia\Database\Database;
use Utopia\Database\Document;

final class ProviderDefaults
{
    public const STORAGE_KEY = 'messagingDefaults';

    public static function selection(Document $project, string $type): array
    {
        return $project->getAttribute('smtp', [])[self::STORAGE_KEY][$type] ?? [];
    }

    public static function ids(Document $project): Document
    {
        return new Document([
            'email' => self::selection($project, MESSAGE_TYPE_EMAIL)['id'] ?? '',
            'sms' => self::selection($project, MESSAGE_TYPE_SMS)['id'] ?? '',
        ]);
    }

    public static function active(Database $db, array $selection): ?Document
    {
        $id = $selection['id'] ?? '';
        if ($id === '') {
            return null;
        }

        $provider = $db->getAuthorization()->skip(fn () => $db->getDocument('providers', $id));
        if ($provider->isEmpty() || ! $provider->getAttribute('enabled', false) || $provider->getSequence() !== ($selection['sequence'] ?? null)) {
            return null;
        }

        return $provider;
    }

    public static function forAuth(Database $db, Document $project, string $type, string $id): ?Document
    {
        $selection = self::selection($project, $type);
        if (($selection['id'] ?? '') !== $id || self::active($db, $selection) === null) {
            return null;
        }

        // Auth uses the credentials approved by a project administrator. Messaging-only keys
        // can edit the provider but cannot change the destination of login codes.
        return new Document($selection['provider']);
    }
}
