<?php

namespace Appwrite\Platform\Modules\Support;

use Appwrite\Auth\Key;
use Appwrite\Extend\Exception;
use Appwrite\Utopia\Database\Documents\User;
use Utopia\Database\Attribute;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\Duplicate;
use Utopia\Database\Exception\NotFound;
use Utopia\Database\Index;
use Utopia\Database\Query;

final class SupportRoster
{
    public const USER_PREFIX = 'support-agent-';

    private const COLLECTION = 'supportAgents';

    public static function isAgentAccount(string $userId): bool
    {
        return str_starts_with($userId, self::USER_PREFIX);
    }

    public static function isAdministrator(string $mode, array $roles): bool
    {
        return $mode === APP_MODE_ADMIN
            && (in_array(User::ROLE_OWNER, $roles, true) || in_array(User::ROLE_ADMIN, $roles, true));
    }

    public static function requireAdministrator(Document $project, User $user, string $mode, ?Key $apiKey, Database $db): void
    {
        if ($apiKey !== null || $user->isEmpty() || $project->isEmpty() || $project->getId() === 'console'
            || ! self::isAdministrator($mode, $db->getAuthorization()->getRoles())) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }
    }

    private static function id(Document $project, string $userId): string
    {
        return substr(hash('sha256', $project->getSequence().':'.$userId), 0, 32);
    }

    private static function exists(Database $db): bool
    {
        try {
            return ! $db->getCollection(self::COLLECTION)->isEmpty();
        } catch (NotFound) {
            return false;
        }
    }

    public static function prepare(Database $db): void
    {
        $db->getAuthorization()->skip(function () use ($db) {
            if (self::exists($db)) {
                return;
            }
            try {
                $db->createCollection(Collection::create(
                    id: self::COLLECTION,
                    attributes: [
                        Attribute::string(key: 'project', size: 36, required: true),
                        Attribute::string(key: 'userId', size: 36, required: true),
                        Attribute::string(key: 'sequence', size: 36, required: true),
                        Attribute::string(key: 'centerId', size: 36, required: true),
                        Attribute::string(key: 'name', size: 128, required: true),
                        Attribute::string(key: 'email', size: 320, default: ''),
                        Attribute::string(key: 'phone', size: 32, default: ''),
                        Attribute::boolean(key: 'enabled', default: true),
                    ],
                    indexes: [Index::key(key: 'project_agents', attributes: ['project'])],
                ));
            } catch (Duplicate) {
                // Another administrator provisioned the roster.
            }
        });
    }

    public static function active(Database $db, Document $project, Document $user): ?Document
    {
        if (! self::isAgentAccount($user->getId()) || $project->getId() === 'console' || ! $user->getAttribute('status', true)) {
            return null;
        }

        return $db->getAuthorization()->skip(function () use ($db, $project, $user) {
            if (! self::exists($db)) {
                return null;
            }
            $agent = $db->getDocument(self::COLLECTION, self::id($project, $user->getId()));
            if ($agent->isEmpty() || ! $agent->getAttribute('enabled', false)
                || $agent->getAttribute('sequence') !== (string) $user->getSequence()) {
                return null;
            }

            return $agent;
        });
    }

    public static function validateLogin(Database $db, Document $project, Document $account, bool $agentLogin): void
    {
        if ($agentLogin && self::active($db, $project, $account) === null) {
            throw new Exception(Exception::USER_INVALID_CREDENTIALS);
        }
        if (! $agentLogin && self::isAgentAccount($account->getId())) {
            throw new Exception(Exception::USER_INVALID_CREDENTIALS);
        }
    }

    public static function register(Database $db, Document $project, Document $user, string $centerId): array
    {
        $agent = $db->getAuthorization()->skip(fn () => $db->createDocument(self::COLLECTION, new Document([
            '$id' => self::id($project, $user->getId()),
            'project' => (string) $project->getSequence(),
            'userId' => $user->getId(),
            'sequence' => (string) $user->getSequence(),
            'centerId' => $centerId,
            'name' => $user->getAttribute('name'),
            'email' => $user->getAttribute('email') ?? '',
            'phone' => $user->getAttribute('phone') ?? '',
            'enabled' => true,
        ])));

        return self::present($agent);
    }

    public static function list(Database $db, Document $project): array
    {
        return $db->getAuthorization()->skip(fn () => self::exists($db)
            ? array_map(self::present(...), $db->find(self::COLLECTION, [
                Query::equal('project', [(string) $project->getSequence()]), Query::orderAsc('name'), Query::limit(100),
            ]))
            : []);
    }

    public static function setEnabled(Database $db, Document $project, string $userId, bool $enabled): array
    {
        return $db->getAuthorization()->skip(fn () => $db->withTransaction(function () use ($db, $project, $userId, $enabled) {
            if (! self::exists($db)) {
                throw new Exception(Exception::USER_NOT_FOUND);
            }
            $id = self::id($project, $userId);
            $agent = $db->getDocument(self::COLLECTION, $id, forUpdate: true);
            if ($agent->isEmpty()) {
                throw new Exception(Exception::USER_NOT_FOUND);
            }
            $agent = $db->updateDocument(self::COLLECTION, $id, new Document(['enabled' => $enabled]));
            if (! $enabled) {
                SupportStore::releaseAgent($db, (string) $project->getSequence(), 'project:'.$agent->getAttribute('sequence'));
            }

            return self::present($agent);
        }));
    }

    public static function deleteProject(Database $db, string $project): void
    {
        $db->getAuthorization()->skip(function () use ($db, $project) {
            if (self::exists($db)) {
                $db->deleteDocuments(self::COLLECTION, [Query::equal('project', [$project])]);
            }
        });
    }

    private static function present(Document $agent): array
    {
        return [
            'id' => $agent->getAttribute('userId'),
            'name' => $agent->getAttribute('name'),
            'email' => $agent->getAttribute('email'),
            'phone' => $agent->getAttribute('phone'),
            'centerId' => $agent->getAttribute('centerId'),
            'enabled' => $agent->getAttribute('enabled'),
        ];
    }
}
