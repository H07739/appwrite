import { expect, test } from 'bun:test'
import {
  bannerExample,
  defaultBanner,
  parseBanner,
  validBanner,
} from '@/components/pages/projects/$projectId/remote-config/banner'

test('announcement editor recognizes its own keys only and respects both inclusive dates', () => {
  const value = {
    ...defaultBanner,
    title: 'تنبيه',
    message: 'تحديث',
    startsOn: '2028-02-29',
    endsOn: '2028-02-29',
  }
  expect(parseBanner(JSON.stringify(value))).toEqual(value)
  expect(
    parseBanner(JSON.stringify({ ...value, unknown: 'keep me' })),
  ).toBeUndefined()
  expect(
    parseBanner(JSON.stringify({ ...value, startsOn: '2027-02-29' })),
  ).toBeUndefined()
  expect(parseBanner('{')).toBeUndefined()
  expect(validBanner(value)).toBe(true)
  expect(validBanner({ ...value, endsOn: '2028-02-28' })).toBe(false)
  expect(validBanner(defaultBanner)).toBe(false)
})

test('browser example displays text, removes stale content and honors both UTC dates', () => {
  const children: { textContent: string }[] = []
  const target = {
    hidden: true,
    dataset: {},
    replaceChildren: () => {
      children.length = 0
    },
    append: (...nodes: { textContent: string }[]) => children.push(...nodes),
  }
  const doc = { getElementById: () => target, createElement: () => ({}) }
  const run = new Function('document', 'values', 'Date', bannerExample)
  const entry = {
    ...defaultBanner,
    title: '<img src=x>',
    message: 'Welcome!',
    startsOn: '2028-02-29',
    endsOn: '2028-03-01',
  }
  for (const [date, shown] of [
    ['2028-02-28', false],
    ['2028-02-29', true],
    ['2028-03-01', true],
    ['2028-03-02', false],
  ] as const) {
    run(
      doc,
      { app_announcement: entry },
      class extends Date {
        constructor() {
          super(date)
        }
      },
    )
    expect(target.hidden).toBe(!shown)
    expect(children.map((x) => x.textContent)).toEqual(
      shown ? [entry.title, entry.message] : [],
    )
  }
})
