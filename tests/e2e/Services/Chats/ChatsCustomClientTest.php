<?php

declare(strict_types=1);

namespace Tests\E2E\Services\Chats;

use Tests\E2E\Client;
use Tests\E2E\Scopes\ProjectCustom;
use Tests\E2E\Scopes\Scope;
use Tests\E2E\Scopes\SideClient;
use WebSocket\Client as WebSocketClient;

final class ChatsCustomClientTest extends Scope
{
    use ProjectCustom;
    use SideClient;

    private function request(string $method, string $path, array $headers, array $body = [], int $expected = 200): array
    {
        $response = $this->client->call($method, '/chats'.$path, $headers, $body);
        self::assertSame($expected, $response['headers']['status-code'], $method.' /chats'.$path);

        return $response['body'];
    }

    public function testPrivateConversationsAndGroupMembership(): void
    {
        $project = $this->getProject()['$id'];
        $headers = [
            'origin' => 'http://localhost',
            'content-type' => 'application/json',
            'x-appwrite-project' => $project,
        ];
        $staff = $headers + [
            'x-appwrite-mode' => 'admin',
            'cookie' => 'a_session_console='.$this->getRoot()['session'],
        ];
        $session = static fn (array $user): array => $headers + [
            'cookie' => 'a_session_'.$project.'='.$user['session'],
        ];
        $first = $this->getUser(true);
        $second = $this->getUser(true);
        $third = $this->getUser(true);
        $alice = $session($first);
        $bob = $session($second);
        $eve = $session($third);

        self::assertSame(['enabled' => false], $this->request(Client::METHOD_GET, '/status', $headers));
        $this->request(Client::METHOD_GET, '', $headers, [], 401);
        $this->request(Client::METHOD_GET, '', $alice, [], 403);
        self::assertSame(['enabled' => false, 'revision' => 0], $this->request(Client::METHOD_GET, '/settings', $staff));
        $enabled = $this->request(Client::METHOD_PUT, '/settings', $staff, ['enabled' => true, 'revision' => 0]);

        try {
            $token = $this->client->call(Client::METHOD_POST, '/account/jwts', $alice);
            self::assertSame(201, $token['headers']['status-code']);
            $jwt = $headers + ['x-appwrite-jwt' => $token['body']['jwt']];
            $this->request(Client::METHOD_GET, '', $staff, [], 401);
            $this->request(Client::METHOD_GET, '/settings', $jwt, [], 401);
            $this->request(Client::METHOD_GET, '/settings', $alice, [], 401);
            $this->request(Client::METHOD_PUT, '/settings', $staff, ['enabled' => false, 'revision' => 0], 409);
            $dm = $this->request(Client::METHOD_POST, '', $alice, ['kind' => 'direct', 'memberIds' => [$second['$id']]]);
            $same = $this->request(Client::METHOD_POST, '', $bob, ['kind' => 'direct', 'memberIds' => [$first['$id']]]);
            self::assertSame($dm['id'], $same['id']);
            $room = '/'.$dm['id'];
            $messages = $room.'/messages';
            $this->request(Client::METHOD_GET, $messages, $staff, [], 401);
            $this->request(Client::METHOD_GET, $messages, $eve, [], 404);
            $body = ['clientId' => 'retry', 'text' => 'أهلاً'];
            $socket = new WebSocketClient('ws://appwrite.test/v1/realtime?project='.rawurlencode($project), [
                'headers' => ['origin' => 'http://localhost'],
                'timeout' => 5,
            ]);
            try {
                $next = static fn (): array => json_decode($socket->receive(), true, flags: JSON_THROW_ON_ERROR);
                $send = static fn (string $type, array $data) => $socket->send(json_encode(compact('type', 'data'), JSON_THROW_ON_ERROR));
                self::assertSame('connected', $next()['type']);
                $send('authentication', ['jwt' => $token['body']['jwt']]);
                self::assertTrue($next()['data']['success']);
                $send('subscribe', [['subscriptionId' => 'chat', 'channels' => ['chats.'.$dm['id']]]]);
                self::assertTrue($next()['data']['success']);
                $sent = $this->request(Client::METHOD_POST, $messages, $jwt, $body);
                $event = $next();
                self::assertSame('event', $event['type']);
                self::assertSame(['chat'], $event['data']['subscriptions']);
                self::assertSame(['message.created'], $event['data']['events']);
                self::assertSame($dm['id'], $event['data']['payload']['roomId']);
                self::assertSame($sent['id'], $event['data']['payload']['message']['id']);
                self::assertSame($body['text'], $event['data']['payload']['message']['text']);
                self::assertArrayNotHasKey('chatAudience', $event['data']);
            } finally {
                $socket->close();
            }
            self::assertSame($sent['id'], $this->request(Client::METHOD_POST, $messages, $alice, $body)['id']);
            self::assertSame(1, $this->request(Client::METHOD_GET, $messages, $bob)['room']['unread']);
            $reply = $this->request(Client::METHOD_POST, $messages, $bob, [
                'text' => 'Hello',
                'clientId' => 'reply',
                'replyTo' => $sent['id'],
            ]);
            $newer = $this->request(Client::METHOD_GET, $messages, $jwt, ['after' => $sent['id']]);
            self::assertSame([$reply['id']], array_column($newer['messages'], 'id'));
            self::assertSame($sent['id'], $newer['messages'][0]['replyTo']);
            $message = $messages.'/'.$sent['id'];
            $this->request(Client::METHOD_PATCH, $message, $bob, ['action' => 'delete', 'revision' => 1], 404);
            $this->request(Client::METHOD_PATCH, $room, $bob, ['action' => 'star', 'value' => $sent['id']]);
            $list = ['view' => 'starred'];
            self::assertSame([], $this->request(Client::METHOD_GET, $messages, $alice, $list)['messages']);
            $this->request(Client::METHOD_PATCH, $message, $alice, ['action' => 'edit', 'value' => 'Edited', 'revision' => 1]);
            self::assertSame('Edited', $this->request(Client::METHOD_GET, $messages, $bob, $list)['messages'][0]['text']);
            $this->request(Client::METHOD_PATCH, $message, $alice, ['action' => 'delete', 'revision' => 1], 409);
            $this->request(Client::METHOD_PATCH, $message, $alice, ['action' => 'delete', 'revision' => 2]);
            self::assertSame([], $this->request(Client::METHOD_GET, $messages, $bob, $list)['messages']);
            $this->request(Client::METHOD_PATCH, $room, $alice, ['action' => 'block', 'value' => '1']);
            $this->request(Client::METHOD_POST, $messages, $bob, ['text' => 'Blocked', 'clientId' => 'blocked'], 401);

            $group = $this->request(Client::METHOD_POST, '', $alice, [
                'kind' => 'group',
                'title' => 'أصدقائي',
                'memberIds' => [$second['$id'], $third['$id']],
            ]);
            $groupPath = '/'.$group['id'];
            $this->request(Client::METHOD_POST, $groupPath.'/messages', $eve, ['text' => 'Hello', 'clientId' => 'group']);
            $this->request(Client::METHOD_PATCH, $groupPath, $eve, ['action' => 'leave', 'value' => '1']);
            $this->request(Client::METHOD_GET, $groupPath.'/messages', $eve, [], 404);
            $history = $this->request(Client::METHOD_GET, $groupPath.'/messages', $bob);
            self::assertCount(2, $history['room']['members']);
            self::assertSame('Hello', $history['messages'][0]['text']);

            $otherToken = $this->client->call(Client::METHOD_POST, '/account/jwts', $bob);
            self::assertSame(201, $otherToken['headers']['status-code']);
            $otherJwt = $headers + ['x-appwrite-jwt' => $otherToken['body']['jwt']];
            $this->request(Client::METHOD_GET, $groupPath.'/messages', $otherJwt);
            $logout = $this->client->call(Client::METHOD_DELETE, '/account/sessions/current', $bob);
            self::assertSame(204, $logout['headers']['status-code']);
            $this->request(Client::METHOD_GET, $groupPath.'/messages', $otherJwt, [], 401);
        } finally {
            $this->request(Client::METHOD_PUT, '/settings', $staff, ['enabled' => false, 'revision' => $enabled['revision']]);
        }
        $this->request(Client::METHOD_GET, '', $alice, [], 403);
        $this->request(Client::METHOD_GET, '', $jwt, [], 403);
        $this->request(Client::METHOD_GET, '', $staff, [], 401);
    }
}
