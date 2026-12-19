import { expect, test } from 'bun:test'
import {
  bundle,
  parseBundle,
  missingKeys,
  importMissing,
} from '@/components/pages/projects/$projectId/remote-config/transfer'
const source = [
  { key: 'theme', type: 'string', value: 'أزرق', enabled: true, revision: 12 },
  { key: 'acl', type: 'json', value: '{"n":1}', enabled: false, revision: 5 },
  { key: 'count', type: 'number', value: '2', enabled: false, revision: 1 },
] as const
test('settings round-trip by key, without publication state or revisions', () => {
  const data = parseBundle(bundle(source))
  expect(data).toEqual(
    source.map(({ key, type, value }) => ({ key, type, value })),
  )
  expect(missingKeys(data!, [source[0]])).toEqual(data!.slice(1))
})
test('invalid or duplicate entries reject the entire import before saving', () => {
  expect(parseBundle('null')).toBeNull()
  expect(parseBundle(bundle([...source, source[1]]))).toBeNull()
  expect(
    parseBundle(
      bundle([...source, { key: 'bad key', type: 'string', value: 'a' }]),
    ),
  ).toBeNull()
  expect(
    parseBundle(
      bundle([...source, { key: 'bad', type: 'boolean', value: '0' }]),
    ),
  ).toBeNull()
  expect(
    parseBundle(
      bundle([
        ...source,
        { key: 'more', type: 'string', value: 'أ'.repeat(2049) },
      ]),
    ),
  ).toBeNull()
  expect(
    parseBundle(
      bundle([...source, { key: 'invalid', type: 'json', value: '{' }]),
    ),
  ).toBeNull()
})
test('transfer forces disabled values and safely skips concurrent creates', async () => {
  const seen: unknown[] = []
  const result = await importMissing(
    source,
    async (value) => {
      seen.push(value)
      if (value.key === 'acl') throw { code: 409 }
    },
    () => {},
    () => false,
  )
  expect(result).toEqual({ added: 2, skipped: 1 })
  expect(seen).toEqual(
    source.map(({ key, type, value }) => ({
      key,
      type,
      value,
      enabled: false,
    })),
  )
})
test('import stops after leaving the page or encountering non-conflict errors', async () => {
  let calls = 0
  const result = await importMissing(
    source,
    async () => {
      calls++
    },
    () => {},
    () => calls > 0,
  )
  expect(result).toEqual({ added: 1, skipped: 0 })
  await expect(
    importMissing(
      source,
      async () => {
        throw Error('No permission')
      },
      () => {},
      () => false,
    ),
  ).rejects.toThrow('No permission')
})
