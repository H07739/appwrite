<?php

namespace Appwrite\Platform\Modules\Chats;

use Appwrite\Extend\Exception;
use Appwrite\Messaging\Adapter\Realtime;
use Appwrite\Platform\Modules\Support\SupportRoster;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Role;

final class ChatEvents
{
    public function __construct(private Document $project, private Realtime $realtime)
    {
    }

    // Only the server knows this identity. Public IDs can be reused after account deletion.
    public static function identity(?Document $project, Document $user, ?string $sessionId): ?string
    {
        if (!$project?->getSequence() || $project->getId() === 'console' || !$user->getSequence()
            || !$sessionId || !$user->getAttribute('status') || SupportRoster::isAgentAccount($user->getId())) {
            return null;
        }
        foreach ($user->getAttribute('sessions', []) as $session) {
            if ($session->getId() === $sessionId && $session->getAttribute('provider') !== SESSION_PROVIDER_ANONYMOUS) {
                return $project->getSequence().':'.$user->getSequence();
            }
        }

        return null;
    }

    public static function authorize(array $channels, ?string $identity, ?Document $project, Database $platform): void
    {
        foreach ($channels as $channel) {
            if ($channel !== 'chats' && !str_starts_with((string) $channel, 'chats.')) {
                continue;
            }
            if (!$identity || !$project || !(new Settings($platform, (string) $project->getSequence()))->get()['enabled']) {
                throw new Exception(Exception::USER_UNAUTHORIZED, 'A registered project session and enabled chats are required.');
            }

            return;
        }
    }

    public function publish(string $event, array $payload, array $members): void
    {
        $audience = [];
        foreach ($members as $key => $member) {
            if ($member['left'] ?? false) {
                continue;
            }
            $role = Role::user($member['id'])->toString();
            $audience[$role] = $this->project->getSequence().':'.substr($key, 1);
        }

        $this->realtime->send(
            projectId: $this->project->getId(),
            payload: $payload,
            events: [$event],
            channels: ['chats', 'chats.'.$payload['roomId']],
            roles: array_keys($audience),
            options: ['chatAudience' => $audience],
        );
    }
}
