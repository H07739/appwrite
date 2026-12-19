import { afterAll, afterEach, expect, test } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import '@/lib/appwrite/sdk'

GlobalRegistrator.register({ url: 'https://console.example.test' })
const { QueryClient, QueryClientProvider } = await import(
  '@tanstack/react-query'
)
const { act, cleanup, fireEvent, render, waitFor, within } = await import(
  '@testing-library/react'
)
const { View } = await import(
  '@/components/pages/projects/$projectId/project-tasks/View'
)

afterEach(() => cleanup())
afterAll(async () => GlobalRegistrator.unregister())

const unpaid = {
  id: 'task1',
  title: 'Confirm shipment',
  description: 'Call the operator',
  status: 'todo',
  priority: 'high',
  dueDate: '2001-01-01',
  revision: 1,
  createdBy: 'Sam',
  updatedBy: 'Alex',
  createdAt: '2000-12-31T00:00:00Z',
  updatedAt: '2000-12-31T00:00:00Z',
}
const done = {
  ...unpaid,
  id: 'task2',
  title: 'Review metrics',
  description: '',
  status: 'done',
  priority: 'low',
}
const key = ['project', 'project1', 'tasks']

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  queryClient.setQueryData(key, { tasks: [unpaid, done] })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <View projectId="project1" />
    </QueryClientProvider>,
  )
  return { view, queryClient }
}

test('filters task columns and marks only unfinished overdue tasks', () => {
  const { view } = setup()
  const pending = view.getByRole('region', { name: 'Not started' })
  expect(within(pending).getByText('Confirm shipment')).toBeTruthy()
  expect(within(pending).getByText('Past due')).toBeTruthy()
  const completed = view.getByRole('region', { name: 'Done' })
  expect(within(completed).queryByText('Past due')).toBeNull()
  expect(within(pending).getByText('Sam')).toBeTruthy()
  expect(within(pending).getByText('Alex')).toBeTruthy()

  fireEvent.change(view.getByLabelText('Priority'), {
    target: { value: 'low' },
  })
  expect(view.queryByText('Confirm shipment')).toBeNull()
  expect(view.getByText('Review metrics')).toBeTruthy()
})

test('keeps an open edit read-only for saving after a newer revision arrives', async () => {
  const { view, queryClient } = setup()
  const pending = view.getByRole('region', { name: 'Not started' })
  fireEvent.click(within(pending).getByRole('button', { name: 'Edit' }))
  const modal = await view.findByRole('dialog', { name: 'Edit task' })
  const save = within(modal).getByRole('button', {
    name: 'Save',
  }) as HTMLButtonElement
  expect(save.disabled).toBe(false)
  act(() => {
    queryClient.setQueryData(key, {
      tasks: [{ ...unpaid, title: 'Updated shipment', revision: 2 }, done],
    })
  })
  await waitFor(() => expect(save.disabled).toBe(true))
  expect(within(modal).getByRole('alert').textContent).toContain(
    'This task changed.',
  )
  expect(
    (within(modal).getByLabelText('Task title') as HTMLInputElement).value,
  ).toBe('Confirm shipment')
})

test('duplicating a completed task opens an independent unscheduled draft', async () => {
  const { view, queryClient } = setup()
  const completed = within(view.getByRole('region', { name: 'Done' }))
  fireEvent.click(completed.getByRole('button', { name: 'Duplicate task' }))
  const draft = within(await view.findByRole('dialog', { name: 'Add task' }))
  expect((draft.getByLabelText('Task title') as HTMLInputElement).value).toBe(
    done.title,
  )
  expect((draft.getByLabelText('Due date') as HTMLInputElement).value).toBe('')
  expect((draft.getByLabelText('Status') as HTMLSelectElement).value).toBe(
    'todo',
  )
  expect((draft.getByLabelText('Priority') as HTMLSelectElement).value).toBe(
    'low',
  )
  fireEvent.click(draft.getByRole('button', { name: 'Cancel' }))
  expect(queryClient.getQueryData<{ tasks: unknown[] }>(key)).toEqual({
    tasks: [unpaid, done],
  })
})
