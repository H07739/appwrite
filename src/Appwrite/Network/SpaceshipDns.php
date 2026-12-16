<?php

namespace Appwrite\Network;

use Appwrite\Extend\Exception;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;
use Utopia\System\System;

final class SpaceshipDns
{
    /** A question mark marks provider fields that can be empty or omitted. */
    public const array FIELDS = [
        'A' => ['address'],
        'AAAA' => ['address'],
        'ALIAS' => ['aliasName'],
        'CAA' => ['flag', 'tag', 'value'],
        'CNAME' => ['cname'],
        'HTTPS' => ['port?', 'scheme?', 'svcPriority', 'targetName', 'svcParams'],
        'MX' => ['exchange', 'preference'],
        'NS' => ['nameserver'],
        'PTR' => ['pointer'],
        'SRV' => ['service', 'protocol', 'priority', 'weight', 'port', 'target'],
        'SVCB' => ['port?', 'scheme?', 'svcPriority', 'targetName', 'svcParams'],
        'TLSA' => ['port', 'protocol', 'usage', 'selector', 'matching', 'associationData'],
        'TXT' => ['value'],
    ];

    public const array NUMBER_FIELDS = ['flag', 'svcPriority', 'preference', 'priority', 'weight', 'usage', 'selector', 'matching'];

    private const int PAGE_SIZE = 50;

    public static function available(Document $team, Authorization $authorization): bool
    {
        $teamId = $team->getId();
        $zone = OrganizationDomain::configured($team);

        return $zone !== ''
            && $zone === System::getEnv('_APP_DNS_SPACESHIP_ZONE', '')
            && $teamId === System::getEnv('_APP_DNS_SPACESHIP_TEAM', '')
            && $authorization->hasRole('team:'.$teamId.'/owner')
            && System::getEnv('_APP_DNS_SPACESHIP_KEY', '') !== ''
            && System::getEnv('_APP_DNS_SPACESHIP_SECRET', '') !== '';
    }

    public function __construct(private readonly string $zone) {}

    public static function record(array $record, bool $save): array
    {
        $type = $record['type'] ?? null;
        $name = $record['name'] ?? null;
        if (! \is_string($type) || ! isset(self::FIELDS[$type])
            || ! \is_string($name) || \strlen($name) > 253
            || ! \preg_match('/^(?:@|\*|(?:\*\.)?[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?(?:\.[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?)*)$/iD', $name)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Invalid DNS record type or relative name.');
        }

        $clean = ['type' => $type, 'name' => \strtolower($name)];
        foreach (self::FIELDS[$type] as $field) {
            $optional = \str_ends_with($field, '?');
            $field = \rtrim($field, '?');
            $value = $record[$field] ?? null;
            if ($optional && ($value === null || $value === '')) {
                continue;
            }

            if (\in_array($field, self::NUMBER_FIELDS, true) || ($type === 'SRV' && $field === 'port')) {
                $valid = \is_int($value) && $value >= ($field === 'port' ? 1 : 0) && $value <= 65535;
            } else {
                $valid = \is_string($value) && \strlen($value) <= 4096
                    && ($value !== '' || \in_array($field, ['value', 'svcParams'], true))
                    && ! \preg_match('/[\x00-\x1f\x7f]/', $value);
                if ($field === 'address' && $valid) {
                    $valid = \filter_var($value, FILTER_VALIDATE_IP, $type === 'A' ? FILTER_FLAG_IPV4 : FILTER_FLAG_IPV6) !== false;
                }
            }

            if (! $valid) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Invalid DNS record field: '.$field.'.');
            }
            $clean[$field] = $value;
        }

        if ($save) {
            $ttl = $record['ttl'] ?? 3600;
            if (! \is_int($ttl) || $ttl < 60 || $ttl > 3600) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'DNS TTL must be between 60 and 3600 seconds.');
            }
            $clean['ttl'] = $ttl;
        }

        return $clean;
    }

    public function list(int $offset): array
    {
        $page = $this->request('GET', '?'.\http_build_query([
            'take' => self::PAGE_SIZE,
            'skip' => $offset,
        ]));
        if (! \is_array($page['items'] ?? null) || ! \is_int($page['total'] ?? null)) {
            throw new Exception(Exception::GENERAL_PROVIDER_FAILURE, 'Spaceship returned an invalid DNS records page.');
        }

        return ['records' => $page['items'], 'total' => $page['total'], 'limit' => self::PAGE_SIZE];
    }

    public function save(array $record): void
    {
        $this->request('PUT', data: ['force' => false, 'items' => [self::record($record, true)]]);
    }

    public function delete(array $record): void
    {
        $this->request('DELETE', data: [self::record($record, false)]);
    }

    public function replace(array $previous, array $record): void
    {
        $old = self::record($previous, false);
        $new = self::record($record, false);
        if ($old['type'] !== 'TXT' && $new['type'] !== 'TXT') {
            $normalize = fn (mixed $value) => \is_string($value) ? \strtolower($value) : $value;
            $same = \array_map($normalize, $old) === \array_map($normalize, $new);
        } else {
            $same = $old === $new;
        }

        $this->save($record);
        if ($same) {
            return;
        }
        try {
            $this->delete($old);
        } catch (Exception) {
            throw new Exception(Exception::GENERAL_PROVIDER_FAILURE, 'The new DNS record was saved, but Spaceship could not remove the old record. Refresh the list before retrying.');
        }
    }

    private function request(string $method, string $query = '', ?array $data = null): array
    {
        $handle = \curl_init('https://spaceship.dev/api/v1/dns/records/'.\rawurlencode($this->zone).$query);
        \curl_setopt_array($handle, [
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_TIMEOUT => 12,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => [
                'Accept: application/json',
                'Content-Type: application/json',
                'X-API-Key: '.System::getEnv('_APP_DNS_SPACESHIP_KEY', ''),
                'X-API-Secret: '.System::getEnv('_APP_DNS_SPACESHIP_SECRET', ''),
            ],
        ]);
        if ($data !== null) {
            \curl_setopt($handle, CURLOPT_POSTFIELDS, \json_encode($data, JSON_THROW_ON_ERROR));
        }
        $body = \curl_exec($handle);
        $status = (int) \curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
        if ($body === false || $status !== ($method === 'GET' ? 200 : 204)) {
            $message = match ($status) {
                400, 409, 422 => 'Spaceship rejected the DNS record. Check its fields and conflicting records.',
                401, 403 => 'Check the Spaceship API credentials and DNS permissions.',
                404 => 'The DNS zone was not found in the connected Spaceship account.',
                429 => 'Spaceship rate limited the request. Try again shortly.',
                default => 'The Spaceship DNS service did not complete the request.',
            };

            throw new Exception(Exception::GENERAL_PROVIDER_FAILURE, $message);
        }

        if ($method !== 'GET') {
            return [];
        }
        $page = \json_decode($body, true);

        return \is_array($page) ? $page : [];
    }
}
