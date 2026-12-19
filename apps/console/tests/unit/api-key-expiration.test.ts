import { expect, test } from 'bun:test'
import {
  matchesKeyExpiration,
  summarizeKeyExpirations,
} from '../../src/components/pages/projects/$projectId/api-keys/key-expiration'

const now = Date.parse('2026-12-19T12:00:00.000Z')

test('uses the same expiration boundary as the key check and includes the full windows', () => {
  expect(matchesKeyExpiration('2026-12-19T11:59:59.999Z', 'expired', now)).toBe(
    true,
  )
  expect(matchesKeyExpiration('2026-12-19T12:00:00.000Z', 'expired', now)).toBe(
    false,
  )
  expect(
    matchesKeyExpiration('2026-12-26T15:00:00.000+03:00', 'within7', now),
  ).toBe(true)
  expect(matchesKeyExpiration('2026-12-26T12:00:00.001Z', 'within7', now)).toBe(
    false,
  )
  expect(
    matchesKeyExpiration('2027-01-18T12:00:00.000Z', 'within30', now),
  ).toBe(true)
  expect(
    matchesKeyExpiration('2027-01-18T12:00:00.001Z', 'within30', now),
  ).toBe(false)
  expect(
    matchesKeyExpiration('2026-12-18T12:00:00.000Z', 'within30', now),
  ).toBe(false)
})

test('shows unset expiration separately from invalid dates', () => {
  expect(matchesKeyExpiration(null, 'never', now)).toBe(true)
  expect(matchesKeyExpiration('', 'never', now)).toBe(true)
  expect(matchesKeyExpiration('unknown', 'never', now)).toBe(false)
  expect(matchesKeyExpiration('unknown', 'expired', now)).toBe(false)
  expect(matchesKeyExpiration('unknown', 'within30', now)).toBe(false)
  expect(matchesKeyExpiration('unknown', 'all', now)).toBe(true)
})

test('summarizes the same counts as the filters and finds the earliest usable date', () => {
  const rows = [
    { expire: '2027-02-10T12:00:00.000Z' },
    { expire: null },
    { expire: '2026-12-18T12:00:00.000Z' },
    { expire: '2026-12-21T12:00:00.000Z' },
    { expire: '2027-01-10T12:00:00.000Z' },
    { expire: '2026-12-20T12:00:00.000Z' },
    { expire: 'invalid' },
  ]
  const summary = summarizeKeyExpirations(rows, now)
  expect(summary.counts).toEqual({
    all: 7,
    expired: 1,
    within7: 2,
    within30: 3,
    never: 1,
  })
  expect(summary.nearest).toBe(Date.parse('2026-12-20T12:00:00.000Z'))
  for (const filter of Object.keys(
    summary.counts,
  ) as (keyof typeof summary.counts)[]) {
    expect(
      rows.filter(({ expire }) => matchesKeyExpiration(expire, filter, now)),
    ).toHaveLength(summary.counts[filter])
  }
  expect(summarizeKeyExpirations(rows.slice(1, 3), now).nearest).toBeNull()
})
