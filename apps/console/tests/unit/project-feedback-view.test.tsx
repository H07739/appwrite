import { afterAll, afterEach, expect, spyOn, test } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'

GlobalRegistrator.register({ url: 'https://console.example.test' })
const { sdk } = await import('@/lib/appwrite/sdk')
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

test('creating a task from feedback saves only the reviewed draft on explicit confirmation', async () => {
  const writes: unknown[] = []
  const call = async (
    method: string,
    url: URL,
    _headers: object,
    body: object,
  ) => {
    if (method === 'get')
      return { enabled: true, revision: 2, items: [item], more: false }
    writes.push({ method, path: url.pathname, body })
    return { ...body, id: 'task-new', revision: 1 }
  }
  const client = {
    config: { endpoint: 'https://backend.example.test/v1' },
    call,
  }
  const spy = spyOn(sdk, 'forProject').mockImplementation(
    () =>
      ({ project: { client } }) as unknown as ReturnType<typeof sdk.forProject>,
  )
  const cache = new QueryClient()
  const key = ['project', 'project1', 'tasks']
  cache.setQueryData(key, { tasks: [] })
  try {
    const page = render(
      <QueryClientProvider client={cache}>
        <View projectId="project1" />
      </QueryClientProvider>,
    )
    const trigger = await page.findByRole('button', { name: 'Create task' })
    fireEvent.click(trigger)
    const dialog = within(await page.findByRole('dialog', { name: 'Add task' }))
    expect(
      (dialog.getByLabelText('Description') as HTMLTextAreaElement).value,
    ).toBe(item.comment)
    fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(page.queryByRole('dialog')).toBeNull())
    expect(writes).toEqual([])
    fireEvent.click(trigger)
    const editor = within(await page.findByRole('dialog'))
    fireEvent.change(editor.getByLabelText('Priority'), {
      target: { value: 'high' },
    })
    fireEvent.click(editor.getByRole('button', { name: 'Save' }))
    await page.findByText(
      'Task saved to Project tasks. Feedback status is unchanged.',
    )
    expect(writes).toEqual([
      {
        method: 'post',
        path: '/v1/project-tasks',
        body: {
          title: 'Review feedback (4/5)',
          description: item.comment,
          status: 'todo',
          priority: 'high',
          dueDate: '',
        },
      },
    ])
    expect(cache.getQueryData<{ tasks: unknown[] }>(key)).toEqual({
      tasks: [expect.objectContaining({ id: 'task-new' })],
    })
    expect(page.getByText(item.comment)).toBeTruthy()
  } finally {
    spy.mockRestore()
  }
})
