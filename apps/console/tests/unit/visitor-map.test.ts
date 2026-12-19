import { expect, test } from 'bun:test'
import {
  formatVisitIp,
  orderVisits,
  scopeVisits,
  summarizeVisits,
  visitorCsv,
  type Visit,
} from '@/components/pages/projects/$projectId/visitor-map/visits'

const visits: Visit[] = [
  {
    id: 'a',
    ip: '192.0.2.42',
    country: 'IQ',
    host: 'travel.example.test',
    activeSeconds: 90,
    lastSeenAt: 1_800_000_030,
    active: true,
  },
  {
    id: 'b',
    ip: '2001:db8:1:2::42',
    country: 'DE',
    host: 'travel.example.test',
    activeSeconds: 5,
    lastSeenAt: 1_800_000_050,
    active: false,
  },
  {
    id: 'c',
    ip: '198.51.100.85',
    country: 'IQ',
    host: 'help.example.test',
    activeSeconds: 90,
    lastSeenAt: 1_800_000_070,
    active: true,
  },
]
const scope = { host: '', status: 'all' as const, search: '', maskIps: true }
function country(code: string) {
  return code === 'IQ' ? 'العراق' : 'ألمانيا'
}
const ids = (rows: readonly Visit[]) => rows.map(({ id }) => id)
const columns: [string, string, string, string, string, string] = [
  'IP address',
  'Country',
  'Website',
  'Active time',
  'Last seen (UTC)',
  'Status',
]

test('combines website, activity, and localized search within the current rows', () => {
  const host = 'travel.example.test'
  expect(
    ids(
      scopeVisits(
        visits,
        { ...scope, host, status: 'active', search: ' العراق ' },
        country,
      ),
    ),
  ).toEqual(['a'])
  expect(
    ids(
      scopeVisits(
        visits,
        { ...scope, host, status: 'inactive', search: 'de' },
        country,
      ),
    ),
  ).toEqual(['b'])
  expect(
    ids(
      scopeVisits(
        visits,
        { ...scope, host, status: 'active', search: 'ألمانيا' },
        country,
      ),
    ),
  ).toEqual([])
  expect(
    ids(
      scopeVisits(visits, { ...scope, search: ' HELP.EXAMPLE.TEST ' }, country),
    ),
  ).toEqual(['c'])
})

test('masks IP addresses before display and search', () => {
  expect(formatVisitIp('192.0.2.42', true)).toBe('192.0.2.x')
  expect(formatVisitIp('2001:db8:1:2::42', true)).toBe('2001:db8:1:…')
  expect(formatVisitIp('::ffff:192.0.2.42', true)).toBe('…')
  expect(formatVisitIp('192.0.2.42', false)).toBe('192.0.2.42')
  expect(
    ids(scopeVisits(visits, { ...scope, search: '192.0.2.42' }, country)),
  ).toEqual([])
  expect(
    ids(
      scopeVisits(
        visits,
        { ...scope, search: '192.0.2.42', maskIps: false },
        country,
      ),
    ),
  ).toEqual(['a'])
  expect(
    ids(scopeVisits(visits, { ...scope, search: '192.0.2.x' }, country)),
  ).toEqual(['a'])
})

test('sorts time and duration without mutating the visits and summarizes only matching records', () => {
  expect(ids(orderVisits(visits, 'recent'))).toEqual(['c', 'b', 'a'])
  expect(ids(orderVisits(visits, 'oldest'))).toEqual(['a', 'b', 'c'])
  expect(ids(orderVisits(visits, 'longest'))).toEqual(['c', 'a', 'b'])
  expect(ids(orderVisits(visits, 'shortest'))).toEqual(['b', 'c', 'a'])
  expect(ids(visits)).toEqual(['a', 'b', 'c'])
  const matched = scopeVisits(
    visits,
    { ...scope, host: 'travel.example.test' },
    country,
  )
  expect(summarizeVisits(matched)).toEqual({
    visits: 2,
    active: 1,
    websites: 1,
    averageActiveSeconds: 47.5,
  })
  expect(summarizeVisits([])).toEqual({
    visits: 0,
    active: 0,
    websites: 0,
    averageActiveSeconds: null,
  })
})

test('exports matching rows in display order, masks IPs, and neutralizes spreadsheet formulas', () => {
  const crafted = [
    { ...visits[0]!, host: '  =1+1,"fixture"' },
    { ...visits[1]!, host: '\t@SUM(1,2)' },
    { ...visits[2]!, host: '＠formula' },
  ]
  const results = orderVisits(crafted, 'recent')
  const csv = visitorCsv(
    results,
    columns,
    country,
    (active) => (active ? 'Active' : 'Inactive'),
    true,
  )
  expect(csv.startsWith('\uFEFFIP address,Country,Website')).toBe(true)
  expect(csv).toContain("198.51.100.x,العراق,'＠formula")
  expect(csv).toContain('"\'\t@SUM(1,2)"')
  expect(csv).toContain('"\'  =1+1,""fixture"""')
  expect(csv.indexOf('198.51.100.x')).toBeLessThan(csv.indexOf('192.0.2.x'))
  expect(csv).not.toContain('192.0.2.42')
  expect(csv).not.toContain('2001:db8:1:2::42')
  const filtered = scopeVisits(
    visits,
    { ...scope, host: 'help.example.test' },
    country,
  )
  const selected = visitorCsv(filtered, columns, country, () => 'Active', true)
  expect(selected).toContain('help.example.test')
  expect(selected).not.toContain('travel.example.test')
})
