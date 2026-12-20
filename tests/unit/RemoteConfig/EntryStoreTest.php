<?php

declare(strict_types=1);

namespace Tests\Unit\RemoteConfig;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\RemoteConfig\EntryStore;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\Duplicate;
use Utopia\Database\Validator\Authorization;
use Utopia\Query\Method;

final class EntryStoreTest extends TestCase
{
    public function test_enabled_entries_are_typed_and_keys_are_case_sensitive(): void
    {
        $store = new EntryStore($this->database(), '1');
        $this->assertSame('{}', json_encode($store->values(), JSON_THROW_ON_ERROR));
        $store->create('Welcome', 'string', 'Hello', true);
        $store->create('welcome', 'boolean', 'false', true);
        $store->create('price', 'number', '2.5e1', true);
        $store->create('config', 'json', '{"theme":"dark","options":["small"]}', true);
        $store->create('nullable', 'json', 'null', true);
        $store->create('draft', 'string', 'Draft value', false);

        $this->assertSame(
            '{"Welcome":"Hello","welcome":false,"price":25,"config":{"theme":"dark","options":["small"]},"nullable":null}',
            json_encode($store->values(), JSON_THROW_ON_ERROR),
        );
        $this->assertSame('2.5e1', $store->list()[2]['value']);
        $this->assertCount(6, $store->list());
    }

    public function test_delete_clears_value_and_recreated_keys_cannot_be_changed_by_stale_clients(): void
    {
        $db = $this->database();
        $store = new EntryStore($db, '1');
        $entry = $store->create('Region', 'string', 'EU', true);
        $this->assertSame(1, $entry['revision']);
        $store->delete('Region', 1);

        $this->assertSame([], $store->list());
        $this->assertSame('{}', json_encode($store->values(), JSON_THROW_ON_ERROR));
        $deleted = $db->getDocument('remoteConfigEntries', substr(hash('sha256', '1:Region'), 0, 32), forUpdate: true);
        $this->assertSame('', $deleted->getAttribute('value'));

        $recreated = $store->create('Region', 'string', 'US', false);
        $this->assertSame(3, $recreated['revision']);
        foreach ([
            fn () => $store->update('Region', 1, 'string', 'Stale', true),
            fn () => $store->delete('Region', 1),
        ] as $operation) {
            try {
                $operation();
                $this->fail('A stale request must not change a recreated key.');
            } catch (Exception $exception) {
                $this->assertSame(Exception::DOCUMENT_UPDATE_CONFLICT, $exception->getType());
            }
        }

        $updated = $store->update('Region', 3, 'string', 'EU', true);
        $this->assertSame(4, $updated['revision']);
        $this->assertSame('{"Region":"EU"}', json_encode($store->values(), JSON_THROW_ON_ERROR));
    }

    public function test_published_audiences_and_recreated_keys(): void
    {
        $store = new EntryStore($this->database(), '1');
        $store->create('publicKey', 'string', 'public', true, 'everyone');
        $store->create('visitor', 'string', 'guest', true, 'guests');
        $store->create('account', 'string', 'member', true);
        $store->create('privateKey', 'string', 'private', true, 'users', ['alice']);
        $store->create('groupKey', 'string', 'group', true, 'teams', ['support']);
        $store->create('draft', 'string', 'draft', false, 'everyone');

        $this->assertSame(['publicKey', 'visitor'], array_keys((array) $store->values(['guests'])));
        $this->assertSame(['publicKey', 'account', 'privateKey'], array_keys((array) $store->values(['users', 'user:alice'])));
        $this->assertSame(['publicKey', 'account', 'groupKey'], array_keys((array) $store->values(['users', 'user:bob', 'team:support'])));
        $store->update('privateKey', 1, 'string', 'edited', true);
        $this->assertSame('edited', $store->values(['users', 'user:alice'])->privateKey);
        $this->assertObjectNotHasProperty('privateKey', $store->values(['users', 'user:bob']));

        $store->delete('publicKey', 1);
        $recreated = $store->create('publicKey', 'string', 'members', true);
        $this->assertSame('signed-in', $recreated['audience']);
        $this->assertObjectNotHasProperty('publicKey', $store->values(['guests']));
    }

    public function test_project_cleanup_does_not_remove_other_projects_entries(): void
    {
        $db = $this->database();
        $first = new EntryStore($db, '1');
        $second = new EntryStore($db, '2');
        $first->create('Region', 'string', 'EU', true);
        $entry = $second->create('Region', 'string', 'US', true);
        EntryStore::deleteProject($db, '1');

        $this->assertSame([], $first->list());
        $this->assertSame([$entry], $second->list());
    }

    #[DataProvider('invalidEntries')]
    public function test_invalid_keys_and_values_are_rejected(string $key, string $type, string $value): void
    {
        $this->expectException(Exception::class);
        (new EntryStore($this->database(), '1'))->create($key, $type, $value, true);
    }

    public static function invalidEntries(): array
    {
        return [
            'underscore prefix' => ['_key', 'string', 'a'],
            'non ASCII key' => ['té', 'string', 'a'],
            'long key' => [str_repeat('a', 65), 'string', 'a'],
            'invalid boolean' => ['a', 'boolean', 'True'],
            'non-numeric value' => ['a', 'number', 'false'],
            'non-finite number' => ['a', 'number', '1e400'],
            'non-finite nested JSON number' => ['a', 'json', '{"example":1e400}'],
            'invalid JSON' => ['a', 'json', ''],
            'oversized UTF-8 value' => ['a', 'string', str_repeat('é', 2049)],
        ];
    }

    private function database(): Database
    {
        $rows = [];
        $db = $this->createStub(Database::class);
        $db->method('getAuthorization')->willReturn(new Authorization());
        $db->method('withTransaction')->willReturnCallback(static fn (callable $change) => $change());
        $db->method('getDocument')->willReturnCallback(function (string $_collection, string $id, array $_queries = [], bool $forUpdate = false) use (&$rows): Document {
            $this->assertTrue($forUpdate);

            return $rows[$id] ?? new Document();
        });
        $db->method('createDocument')->willReturnCallback(static function (string $_collection, Document $entry) use (&$rows): Document {
            if (isset($rows[$entry->getId()])) {
                throw new Duplicate();
            }
            $entry->setAttribute('$updatedAt', '2026-12-19T09:00:00.000+00:00');
            $rows[$entry->getId()] = $entry;

            return $entry;
        });
        $db->method('updateDocument')->willReturnCallback(static function (string $_collection, string $id, Document $changes) use (&$rows): Document {
            return $rows[$id]->setAttributes($changes->getArrayCopy());
        });
        $db->method('find')->willReturnCallback(static function (string $_collection, array $queries) use (&$rows): array {
            return array_values(array_filter($rows, static function (Document $row) use ($queries): bool {
                foreach ($queries as $query) {
                    if ($query->getMethod() === Method::Equal && $row->getAttribute($query->getAttribute()) !== $query->getValues()[0]) {
                        return false;
                    }
                }

                return true;
            }));
        });
        $db->method('deleteDocuments')->willReturnCallback(static function (string $_collection, array $queries) use (&$rows): int {
            $before = count($rows);
            $rows = array_filter($rows, static fn (Document $row) => $row->getAttribute('project') !== $queries[0]->getValues()[0]);

            return $before - count($rows);
        });

        return $db;
    }
}
