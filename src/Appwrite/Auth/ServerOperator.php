<?php

namespace Appwrite\Auth;

use Appwrite\Network\ManagedConsoleDomain;
use Appwrite\Utopia\Database\Documents\User;
use Utopia\Database\Database;
use Utopia\System\System;

final class ServerOperator
{
    public static function canConfigure(Database $database, User $user): bool
    {
        if ($user->isEmpty() || System::getEnv('_APP_EDITION', 'self-hosted') !== 'self-hosted'
            || EncryptionKey::isInsecure(EncryptionKey::current())) {
            return false;
        }

        $operatorTeam = ManagedConsoleDomain::team();
        if ($operatorTeam !== '') {
            return $database->getAuthorization()->skip(function () use ($database, $operatorTeam, $user) {
                $team = $database->getDocument('teams', $operatorTeam);

                return ! $team->isEmpty() && $user->isOwner($database, (string) $team->getSequence());
            });
        }

        // With root-only signup the first Console account is the bootstrap administrator.
        return System::getEnv('_APP_CONSOLE_WHITELIST_ROOT', 'enabled') === 'enabled'
            && (string) $user->getSequence() === '1';
    }
}
