<?php

namespace Appwrite\Platform\Modules\Chats;

use Appwrite\Auth\Key;
use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\Support\SupportRoster;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Request;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Query;

final class Access
{
    private const TEAM_ROLES = [User::ROLE_OWNER, User::ROLE_ADMIN];

    public function __construct(
        private Document $project,
        private User $user,
        private string $mode,
        ?Key $apiKey,
        ?Document $session,
        Request $request,
        private Database $platform,
    ) {
        if ($project->isEmpty() || $project->getId() === 'console' || !$project->getSequence() ||
            $user->isEmpty() || !$user->getSequence() || !$user->getAttribute('status') ||
            $apiKey !== null || $session === null || $session->isEmpty() ||
            $session->getAttribute('provider') === SESSION_PROVIDER_ANONYMOUS ||
            $request->getHeaderLine('x-appwrite-jwt', '') !== '' ||
            SupportRoster::isAgentAccount($user->getId())) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }
        foreach (['Id', 'Email', 'Phone'] as $field) {
            if ($request->getHeaderLine('x-appwrite-impersonate-user-' . strtolower($field), '') !== ''
                || $request->getParam('impersonateUser' . $field, '') !== '') {
                throw new Exception(Exception::USER_UNAUTHORIZED);
            }
        }

        $roles = $platform->getAuthorization()->getRoles();
        if ($mode === APP_MODE_ADMIN && array_intersect(self::TEAM_ROLES, $roles)) {
            return;
        }
        if ($mode !== APP_MODE_DEFAULT || !in_array(User::ROLE_USERS, $roles, true)) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }
        if (!$this->settings()->get()['enabled']) {
            throw new Exception(Exception::GENERAL_SERVICE_DISABLED, 'User chats are disabled for this project.');
        }
    }

    private function settings(): Settings
    {
        return new Settings($this->platform, (string) $this->project->getSequence());
    }

    public function management(): Settings
    {
        if ($this->mode !== APP_MODE_ADMIN) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        return $this->settings();
    }

    public function chat(): Chat
    {
        return new Chat(
            $this->platform,
            (string) $this->project->getSequence(),
            $this->mode === APP_MODE_ADMIN ? 'team' : 'app',
            self::person($this->user),
        );
    }

    // Only expose public IDs and display names. The sequence stays inside Chat,
    // so re-registering a deleted user ID cannot recover its conversations.
    private static function person(Document $account): array
    {
        $name = trim((string) $account->getAttribute('name', ''));

        return [
            'id' => $account->getId(),
            'name' => $name === '' ? $account->getId() : $name,
            'key' => (string) $account->getSequence(),
        ];
    }

    private function teamMembers(array $ids): array
    {
        $queries = [Query::equal('teamInternalId', [$this->project->getAttribute('teamInternalId')]), Query::limit(100)];
        if ($ids !== []) {
            $queries[] = Query::equal('userId', $ids);
        }
        $members = [];
        foreach ($this->platform->find('memberships', $queries) as $membership) {
            if ($membership->getAttribute('confirm') && array_intersect(self::TEAM_ROLES, $membership->getAttribute('roles', []))) {
                $members[$membership->getAttribute('userId')] = (string) $membership->getAttribute('userInternalId');
            }
        }

        return $members;
    }

    public function contacts(): array
    {
        $this->management();

        return $this->platform->getAuthorization()->skip(function (): array {
            $members = $this->teamMembers([]);
            if (!$members) {
                return [];
            }

            $contacts = [];
            foreach ($this->platform->find('users', [Query::equal('$id', array_map('strval', array_keys($members))), Query::limit(100)]) as $person) {
                if ($person->getId() !== $this->user->getId() && $person->getAttribute('status')
                    && ($members[$person->getId()] ?? null) === (string) $person->getSequence()) {
                    $contact = self::person($person);
                    unset($contact['key']);
                    $contacts[] = $contact;
                }
            }

            return $contacts;
        });
    }

    public function recipients(Database $projectDB, array $memberIds): array
    {
        if (!array_is_list($memberIds) || !$memberIds || count($memberIds) > 29
            || count(array_unique($memberIds)) !== count($memberIds)
            || in_array($this->user->getId(), $memberIds, true)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Choose distinct accounts other than yourself.');
        }

        $team = $this->mode === APP_MODE_ADMIN;
        $db = $team ? $this->platform : $projectDB;

        return $db->getAuthorization()->skip(function () use ($memberIds, $db, $team): array {
            $members = $team ? $this->teamMembers($memberIds) : [];
            $people = [];
            foreach ($db->find('users', [Query::equal('$id', $memberIds), Query::limit(count($memberIds))]) as $account) {
                if (!$account->getAttribute('status') || !$account->getSequence() || SupportRoster::isAgentAccount($account->getId())) {
                    continue;
                }
                if ($team && ($members[$account->getId()] ?? null) !== (string) $account->getSequence()) {
                    continue;
                }
                $people[] = self::person($account);
            }
            if (count($people) !== count($memberIds)) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'One or more recipients are unavailable.');
            }

            return $people;
        });
    }
}
