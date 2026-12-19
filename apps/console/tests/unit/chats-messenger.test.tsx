import { afterAll, afterEach, expect, test } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import type {
  ChatApi,
  Message,
  Person,
  Room,
} from '../../src/components/pages/projects/$projectId/chats/api'

GlobalRegistrator.register({ url: 'https://console.example.test' })
const { QueryClient, QueryClientProvider } = await import(
  '@tanstack/react-query'
)
const { act, cleanup, fireEvent, render, waitFor, within } = await import(
  '@testing-library/react'
)
const { Messenger } = await import(
  '../../src/components/pages/projects/$projectId/chats/Messenger'
)

afterEach(cleanup)
afterAll(async () => GlobalRegistrator.unregister())

const me: Person = { id: 'ada', name: 'Ada' }
const date = '2026-12-19T12:00:00.000Z'

function room(id: string, other: string): Room {
  return {
    id,
    kind: 'direct',
    title: '',
    members: [me, { id: other.toLowerCase(), name: other }],
    lastMessage: null,
    updatedAt: date,
    unread: 0,
    starredIds: [],
    pinned: false,
    archived: false,
    blockedByMe: false,
    canSend: true,
    muted: false,
    typing: [],
    readBy: [],
  }
}

function message(id: string, text: string): Message {
  return {
    id,
    text,
    senderId: me.id,
    replyTo: '',
    reactions: [],
    createdAt: date,
    updatedAt: date,
    deleted: false,
    edited: false,
    revision: 1,
  }
}

test('opens a linked room outside the list and reuses the send ID after a failed request', async () => {
  const linked = room('linked', 'Mina')
  const requests: Array<{
    roomId: string
    text: string
    replyTo: string
    clientId: string
  }> = []
  const items: Message[] = []
  const api: ChatApi = {
    rooms: async () => ({ rooms: [], more: false }),
    create: async () => linked,
    messages: async () => ({ room: linked, messages: items, more: false }),
    send: async (roomId, text, replyTo, clientId) => {
      requests.push({ roomId, text, replyTo, clientId })
      if (requests.length === 1) throw new Error('network error')
      const sent = message('sent', text)
      items.push(sent)
      return sent
    },
    change: async () => {
      throw new Error('unexpected change')
    },
    update: async () => linked,
  }
  const page = render(
    <QueryClientProvider client={new QueryClient()}>
      <Messenger api={api} me={me} initialRoomId={linked.id} />
    </QueryClientProvider>,
  )
  await page.findByRole('heading', { name: 'Mina' })
  const composer = page.getByRole('textbox', {
    name: 'Write a message',
  }) as HTMLTextAreaElement
  composer.focus()
  fireEvent.input(composer, { target: { value: 'Hello, Mina' } })
  fireEvent.keyDown(composer, { key: 'Enter', shiftKey: true })
  expect(requests).toHaveLength(0)
  fireEvent.keyDown(composer, { key: 'Enter' })
  await page.findByText('Message could not be sent. Try again.')
  expect(composer.value).toBe('Hello, Mina')
  fireEvent.keyDown(composer, { key: 'Enter' })
  expect(await page.findByText('Hello, Mina')).toBeTruthy()
  expect(requests).toHaveLength(2)
  expect(requests[0]).toEqual(requests[1])
  expect(requests[0]).toMatchObject({
    roomId: 'linked',
    text: 'Hello, Mina',
    replyTo: '',
  })
  expect(requests[0]?.clientId).toMatch(/^[a-f0-9]{32}$/u)
  await waitFor(() => expect(composer.value).toBe(''))
})

test('keeps drafts in their room and requests older messages by the oldest visible ID', async () => {
  const first = room('one', 'Mina')
  const second = room('two', 'Yara')
  const oldest = { ...message('newest', 'Recent note'), senderId: 'mina' }
  const earlier = {
    ...message('earlier', 'Earlier note'),
    createdAt: '2026-12-18T12:00:00.000Z',
  }
  const requests: Array<[string, string | undefined]> = []
  const api: ChatApi = {
    rooms: async () => ({ rooms: [first, second], more: false }),
    create: async () => first,
    messages: async (roomId, cursor) => {
      requests.push([roomId, cursor])
      return roomId === first.id
        ? {
            room: first,
            messages: cursor ? [earlier] : [oldest],
            more: !cursor,
          }
        : { room: second, messages: [], more: false }
    },
    send: async () => {
      throw new Error('unexpected send')
    },
    change: async () => {
      throw new Error('unexpected change')
    },
    update: async (roomId) => (roomId === first.id ? first : second),
  }
  const page = render(
    <QueryClientProvider client={new QueryClient()}>
      <Messenger api={api} me={me} />
    </QueryClientProvider>,
  )
  const list = await page.findByRole('list', { name: 'Conversations' })
  fireEvent.click(within(list).getByRole('button', { name: /Mina/u }))
  await page.findByText('Recent note')
  fireEvent.click(page.getByRole('button', { name: 'Load earlier messages' }))
  await page.findByText('Earlier note')
  expect(requests).toContainEqual(['one', 'newest'])
  const getComposer = () =>
    page.getByRole('textbox', {
      name: 'Write a message',
    }) as HTMLTextAreaElement
  fireEvent.input(getComposer(), {
    target: { value: 'Private draft for Mina' },
  })
  fireEvent.click(page.getByRole('button', { name: 'Back to conversations' }))
  fireEvent.click(within(list).getByRole('button', { name: /Yara/u }))
  expect(getComposer().value).toBe('')
  fireEvent.click(page.getByRole('button', { name: 'Back to conversations' }))
  fireEvent.click(within(list).getByRole('button', { name: /Mina/u }))
  expect(getComposer().value).toBe('Private draft for Mina')
})

test('shows a private in-page alert only for a new incoming message outside the active room', async () => {
  const client = new QueryClient()
  const linked = room('linked', 'Mina')
  const other = room('other', 'Ali')
  const api: ChatApi = {
    rooms: async () => ({ rooms: [linked, { ...other }], more: false }),
    messages: async (id) => ({
      room: id === linked.id ? linked : other,
      messages: [],
      more: false,
    }),
    create: async () => linked,
    change: async () => {
      throw new Error('unexpected change')
    },
    send: async () => {
      throw new Error('unexpected send')
    },
    update: async () => linked,
  }
  const page = render(
    <QueryClientProvider client={client}>
      <Messenger api={api} me={me} initialRoomId={linked.id} />
    </QueryClientProvider>,
  )
  await page.findByRole('heading', { name: 'Mina' })
  await page.findByText('Send the first message below.')
  async function incoming(id: string, muted = false) {
    other.lastMessage = { ...message(id, 'Private ' + id), senderId: 'ali' }
    other.muted = muted
    other.unread++
    await act(async () => {
      await client.refetchQueries({
        predicate: (query) => query.queryKey.at(-1) === 'rooms',
      })
      await new Promise((resolve) => setTimeout(resolve, 10))
    })
    await page.findByText('Private ' + id)
  }
  await incoming('muted', true)
  expect(page.queryByText('New message')).toBeNull()
  await incoming('fresh')
  const alert = await page.findByRole('button', { name: /New message.*Ali/ })
  expect(alert.textContent).not.toContain('Private')
  await act(async () => {
    fireEvent.click(alert)
  })
  await page.findByRole('heading', { name: 'Ali' })
  await page.findByText('Send the first message below.')
  expect(page.queryByText('New message')).toBeNull()
})
