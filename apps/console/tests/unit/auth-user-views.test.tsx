import { afterAll, afterEach, expect, test } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'

const ownsDom = !GlobalRegistrator.isRegistered
if (ownsDom) GlobalRegistrator.register({ url: 'https://console.example.test' })
const { cleanup, fireEvent, render, within } = await import(
  '@testing-library/react'
)
const {
  parseUserViewCriteria,
  readSavedUserViews,
  SavedUserViews,
  userViewStorageKey,
} = await import(
  '@/components/pages/projects/$projectId/auth/_components/SavedUserViews'
)

afterEach(() => cleanup())
afterAll(async () => {
  if (ownsDom) await GlobalRegistrator.unregister()
})

const encodeFilters = (keys: unknown[]) =>
  encodeURIComponent(JSON.stringify(keys))

test('preserves only supported Auth Users filters, search and sort', () => {
  const query = encodeFilters([
    { c: 'status', o: 'equal', v: true, credentials: 'ignore-this' },
    {
      c: 'accessedAt',
      o: 'between',
      v: '2026-12-01T00:00:00.000Z,2026-12-19T00:00:00.000Z',
    },
    { c: 'name', o: 'startsWith', v: 'Ada' },
  ])
  const criteria = parseUserViewCriteria({
    search: ' Ada ',
    sort: 'accessedAt_desc',
    query,
    page: 3,
    password: 'ignore-this',
  })
  expect(criteria?.search).toBe('Ada')
  expect(criteria?.sort).toBe('accessedAt_desc')
  expect(Object.keys(criteria ?? {})).toEqual(['search', 'sort', 'query'])
  expect(decodeURIComponent(criteria?.query ?? '')).not.toContain('ignore-this')

  expect(
    parseUserViewCriteria({
      query: encodeFilters([{ c: 'password', o: 'equal', v: 'example' }]),
    }),
  ).toBeNull()
  expect(
    parseUserViewCriteria({
      query: encodeFilters([{ c: 'status', o: 'regex', v: 'true' }]),
    }),
  ).toBeNull()
  expect(
    parseUserViewCriteria({
      query: encodeFilters([{ c: 'status', o: 'equal', v: ['enabled'] }]),
    }),
  ).toBeNull()
  expect(
    parseUserViewCriteria({
      query: encodeFilters([
        { c: '$createdAt', o: 'between', v: '2026-12-01' },
      ]),
    }),
  ).toBeNull()
  expect(parseUserViewCriteria({ sort: 'password_asc' })).toBeNull()
  expect(parseUserViewCriteria({ search: 'a' })).toBeNull()
  expect(parseUserViewCriteria({})).toEqual({})
})

test('isolates storage by account and project and rejects corrupted or duplicated records', () => {
  const first = userViewStorageKey('account-1', 'project-1')
  const project = userViewStorageKey('account-1', 'project-2')
  const account = userViewStorageKey('account-2', 'project-1')
  expect(new Set([first, project, account]).size).toBe(3)
  const stored = [
    {
      id: 'first',
      name: 'By name',
      criteria: { sort: 'name_asc', page: 50 },
      userData: ['ignore-this'],
    },
    { id: 'second', name: ' Invalid ', criteria: { query: '%%' } },
    { id: 'third', name: 'by name', criteria: {} },
  ]
  expect(readSavedUserViews(JSON.stringify(stored))).toEqual([
    { id: 'first', name: 'By name', criteria: { sort: 'name_asc' } },
  ])
  expect(readSavedUserViews('{not-json')).toEqual([])
})

test('saves a named view, applies its criteria, then renames and deletes it independently', async () => {
  const storageKey = userViewStorageKey('account-fixture', 'project-fixture')
  localStorage.removeItem(storageKey)
  const criteria = { search: 'Ada', sort: 'name_asc' }
  const applied: unknown[] = []
  const view = render(
    <SavedUserViews
      storageKey={storageKey}
      criteria={criteria}
      onApply={(next) => applied.push(next)}
    />,
  )
  const open = () => {
    fireEvent.click(view.getByRole('button', { name: 'Saved user views' }))
    return within(view.getByRole('dialog', { name: 'Saved user views' }))
  }
  let dialog = open()
  expect(dialog.getByText('No user views saved yet.')).toBeDefined()
  fireEvent.click(
    dialog.getByRole('button', { name: 'Save current user view' }),
  )
  const save = (name: string) => {
    const input = dialog.getByRole('textbox', { name: 'User view name' })
    fireEvent.input(input, { target: { value: name } })
    fireEvent.submit(input.closest('form')!)
  }
  save('First view')
  expect(
    readSavedUserViews(localStorage.getItem(storageKey))[0]?.criteria,
  ).toEqual(criteria)
  fireEvent.click(
    dialog.getByRole('button', { name: 'Apply user view First view' }),
  )
  expect(applied).toEqual([criteria])

  dialog = open()
  fireEvent.click(
    dialog.getByRole('button', { name: 'Rename user view First view' }),
  )
  save('Renamed view')
  expect(readSavedUserViews(localStorage.getItem(storageKey))[0]?.name).toBe(
    'Renamed view',
  )
  expect(
    readSavedUserViews(localStorage.getItem(storageKey))[0]?.criteria,
  ).toEqual(criteria)
  fireEvent.click(
    dialog.getByRole('button', { name: 'Delete user view Renamed view' }),
  )
  expect(dialog.getByText('Delete this saved user view?')).toBeDefined()
  fireEvent.click(dialog.getByRole('button', { name: 'Delete' }))
  expect(readSavedUserViews(localStorage.getItem(storageKey))).toEqual([])
  expect(dialog.getByText('No user views saved yet.')).toBeDefined()
})
