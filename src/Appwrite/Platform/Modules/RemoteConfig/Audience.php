<?php

namespace Appwrite\Platform\Modules\RemoteConfig;

use Appwrite\Extend\Exception;
use Utopia\Database\Document;
use Utopia\Database\Permission;
use Utopia\Database\PermissionType;
use Utopia\Database\Role;

final class Audience
{
    public const MODES = ['signed-in', 'guests', 'everyone', 'users', 'teams'];
    public const MAX_IDS = 50;

    /** @return list<string> */
    public static function permissions(string $mode, array $ids): array
    {
        $targeted = $mode === 'users' || $mode === 'teams';
        if (($targeted && $ids === []) || (!$targeted && $ids !== []) || count($ids) > self::MAX_IDS) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Select between 1 and 50 IDs for a targeted audience.');
        }

        $roles = match ($mode) {
            'signed-in' => [Role::users()],
            'guests' => [Role::guests()],
            'everyone' => [Role::any()],
            'users' => array_map(Role::user(...), $ids),
            'teams' => array_map(Role::team(...), $ids),
            default => throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Invalid app settings audience.'),
        };

        return array_values(array_unique(array_map(Permission::read(...), $roles)));
    }

    /** @return list<string> */
    private static function roles(Document $row): array
    {
        return $row->getPermissions() === []
            ? [Role::users()->toString()]
            : $row->getPermissionsByType(PermissionType::Read);
    }

    public static function allows(Document $row, array $viewerRoles): bool
    {
        $allowed = self::roles($row);

        return in_array(Role::any()->toString(), $allowed, true) || array_intersect($allowed, $viewerRoles) !== [];
    }

    public static function present(Document $row): array
    {
        $roles = self::roles($row);
        $mode = match ($roles[0] ?? '') {
            'any' => 'everyone',
            'guests' => 'guests',
            'users' => 'signed-in',
            default => str_starts_with($roles[0] ?? '', 'team:') ? 'teams' : 'users',
        };
        $ids = match ($mode) {
            'users' => array_map(static fn (string $role): string => substr($role, 5), $roles),
            'teams' => array_map(static fn (string $role): string => substr($role, 5), $roles),
            default => [],
        };

        return ['audience' => $mode, 'audienceIds' => $ids];
    }
}
