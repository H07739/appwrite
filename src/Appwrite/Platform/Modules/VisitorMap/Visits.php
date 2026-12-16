<?php

namespace Appwrite\Platform\Modules\VisitorMap;

use Redis;
use RuntimeException;

final class Visits
{
    public const int RETENTION_SECONDS = 86400;
    public const int MAX_VISITS = 2000;
    private const int MAX_HEARTBEAT_GAP = 25;

    // Updating visit time, the index, and its bounded storage is one Redis operation.
    private const string RECORD = <<<'LUA'
        local now = tonumber(redis.call('TIME')[1])
        local id, ip, country, host = ARGV[1], ARGV[2], ARGV[3], ARGV[4]
        local visible = ARGV[5] == '1'
        local retention, maximum, gap = tonumber(ARGV[6]), tonumber(ARGV[7]), tonumber(ARGV[8])
        local old = redis.call('HGET', KEYS[2], id)
        local visit = {id = id, startedAt = now, activeSeconds = 0}
        if old then
            local previous = cjson.decode(old)
            local elapsed = math.max(0, now - previous.lastSeenAt)
            if elapsed < retention then
                visit.startedAt = previous.startedAt
                visit.activeSeconds = previous.activeSeconds
                if previous.visible and elapsed <= gap then
                    visit.activeSeconds = visit.activeSeconds + elapsed
                end
            end
        end
        visit.lastSeenAt = now
        visit.ip = ip
        visit.country = country
        visit.host = host
        visit.visible = visible
        redis.call('HSET', KEYS[2], id, cjson.encode(visit))
        redis.call('ZADD', KEYS[1], now, id)

        local expired = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', now - retention)
        if #expired > 0 then
            redis.call('HDEL', KEYS[2], unpack(expired))
            redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - retention)
        end
        local excess = redis.call('ZCARD', KEYS[1]) - maximum
        if excess > 0 then
            local oldest = redis.call('ZRANGE', KEYS[1], 0, excess - 1)
            redis.call('HDEL', KEYS[2], unpack(oldest))
            redis.call('ZREMRANGEBYRANK', KEYS[1], 0, excess - 1)
        end
        redis.call('EXPIRE', KEYS[1], retention)
        redis.call('EXPIRE', KEYS[2], retention)
        return 1
        LUA;

    /** @var list<string> */
    private readonly array $keys;

    public function __construct(private readonly Redis $redis, string $projectSequence)
    {
        $prefix = 'appwrite:visitor-map:{' . $projectSequence . '}';
        $this->keys = [$prefix . ':index', $prefix . ':visits'];
    }

    public function record(string $id, string $ip, string $country, string $host, bool $visible): void
    {
        $stored = $this->redis->eval(self::RECORD, [
            ...$this->keys, $id, $ip, $country, $host, $visible ? '1' : '0',
            self::RETENTION_SECONDS, self::MAX_VISITS, self::MAX_HEARTBEAT_GAP,
        ], 2);
        if ($stored !== 1) {
            throw new RuntimeException('Could not store the visit.');
        }
    }

    /** @return list<array<string, mixed>> */
    public function list(): array
    {
        $cutoff = '(' . (time() - self::RETENTION_SECONDS);
        $ids = $this->redis->zRevRangeByScore($this->keys[0], '+inf', $cutoff);
        if ($ids === false) {
            throw new RuntimeException('Could not load the visit index.');
        }
        if ($ids === []) {
            return [];
        }

        $records = $this->redis->hMGet($this->keys[1], $ids);
        if ($records === false) {
            throw new RuntimeException('Could not load visits.');
        }

        $visits = [];
        foreach ($records as $record) {
            if (is_string($record)) {
                $visit = json_decode($record, true, flags: JSON_THROW_ON_ERROR);
                $visit['active'] = $visit['visible'] && time() - $visit['lastSeenAt'] <= self::MAX_HEARTBEAT_GAP;
                unset($visit['visible']);
                $visits[] = $visit;
            }
        }

        return $visits;
    }
}
