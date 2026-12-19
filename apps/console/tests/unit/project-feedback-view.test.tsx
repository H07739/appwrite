import { afterAll, afterEach, expect, spyOn, test } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { sdk } from '@/lib/appwrite/sdk'

GlobalRegistrator.register({ url: 'https://console.example.test' })
const { QueryClient, QueryClientProvider } = await import(
  '@tanstack/react-query'
)
const { cleanup, fireEvent, render, waitFor, within } = await import(
  '@testing-library/react'
)
const { View } = await import(
  '../../src/components/pages/projects/$projectId/project-feedback/View'
)

afterEach(() => cleanup())
afterAll(async () => GlobalRegistrator.unregister())

const item = {
  id: 'feedback1',
  rating: 4,
  comment: 'Airport search was easy.',
  status: 'new',
  createdAt: '2026-12-19T00:00:00.000Z',
  updatedAt: '2026-12-19T00:00:00.000Z',
  revision: 1,
}

test('collection starts disabled and revisions accompany enable, review, and confirmed deletion', async () => {
  let settings = { enabled: false, revision: 0 }
  let items = [item]
  const writes: Array<{ method: string; path: string; body: unknown }> = []
  const call = async (
    method: string,
    url: URL,
    _headers: object,
    body: { status: string },
  ) => {
    if (method === 'get') return { ...settings, items, more: false }
    writes.push({ method, path: url.pathname, body })
    if (url.pathname.endsWith('/settings')) {
      settings = { enabled: true, revision: 1 }
      return settings
    }
    if (method === 'delete') {
      items = []
      return undefined
    }
    const updated = { ...items[0]!, status: body.status, revision: 2 }
    items = [updated]
    return updated
  }

  const client = {
    config: { endpoint: 'https://backend.example.test/v1' },
    call,
  }
  const spy = spyOn(sdk, 'forProject').mockImplementation(
    () =>
      ({ project: { client } }) as unknown as ReturnType<typeof sdk.forProject>,
  )
  try {
    const page = render(
      <QueryClientProvider client={new QueryClient()}>
        <View projectId="project1" />
      </QueryClientProvider>,
    )
    expect(await page.findByText('Disabled')).toBeTruthy()
    expect(writes).toEqual([])
    fireEvent.click(page.getByRole('button', { name: 'Enable feedback' }))
    await page.findByText('Enabled')
    const update = page.getByRole('combobox', {
      name: 'Change status for feedback feedback1',
    }) as HTMLSelectElement
    await waitFor(() => expect(update.disabled).toBe(false))
    fireEvent.change(update, { target: { value: 'reviewing' } })
    await waitFor(() => expect(update.value).toBe('reviewing'))
    const deleteTrigger = page.getByRole('button', {
      name: 'Delete feedback feedback1',
    }) as HTMLButtonElement
    await waitFor(() => expect(deleteTrigger.disabled).toBe(false))
    fireEvent.click(deleteTrigger)
    expect(writes).toHaveLength(2)
    const confirmation = await page.findByRole('alertdialog', {
      name: 'Delete feedback',
    })
    fireEvent.click(
      within(confirmation).getByRole('button', { name: 'Delete feedback' }),
    )
    await page.findByText('No feedback on this page.')
    expect(writes).toEqual([
      {
        method: 'put',
        path: '/v1/project-feedback/settings',
        body: { enabled: true, revision: 0 },
      },
      {
        method: 'put',
        path: '/v1/project-feedback/feedback1',
        body: { status: 'reviewing', revision: 1 },
      },
      {
        method: 'delete',
        path: '/v1/project-feedback/feedback1',
        body: { revision: 2 },
      },
    ])
  } finally {
    spy.mockRestore()
  }
})

test('ratings filter the loaded page and next page uses its last feedback id', async () => {
  const queries: Array<string | null> = []
  const call = async (_method: string, url: URL) => {
    const cursor = url.searchParams.get('cursor')
    queries.push(cursor)
    return {
      enabled: true,
      revision: 1,
      items: cursor
        ? [
            {
              ...item,
              id: 'feedback2',
              rating: 1,
              comment: 'Add more destinations.',
            },
          ]
        : [item],
      more: !cursor,
    }
  }
  const client = {
    config: { endpoint: 'https://backend.example.test/v1' },
    call,
  }
  const spy = spyOn(sdk, 'forProject').mockImplementation(
    () =>
      ({ project: { client } }) as unknown as ReturnType<typeof sdk.forProject>,
  )
  try {
    const page = render(
      <QueryClientProvider client={new QueryClient()}>
        <View projectId="project1" />
      </QueryClientProvider>,
    )
    await page.findByText('Airport search was easy.')
    fireEvent.change(page.getByRole('combobox', { name: 'Rating' }), {
      target: { value: '1' },
    })
    expect(page.getByText('No feedback matches these filters.')).toBeTruthy()
    fireEvent.click(page.getByRole('button', { name: 'Next page' }))
    await page.findByText('Add more destinations.')
    expect(page.getByText('Page 2')).toBeTruthy()
    expect(queries).toEqual([null, 'feedback1'])
  } finally {
    spy.mockRestore()
  }
})
