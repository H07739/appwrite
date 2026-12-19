import { afterEach, expect, test } from 'bun:test'
import { createChats } from '../../src/lib/chats/appwrite-chats.mjs'

const original = globalThis.fetch
const originalSocket = globalThis.WebSocket
const options = { endpoint: 'https://api.example.com/v1/', projectId: 'demo' }

afterEach(() => {
  globalThis.fetch = original
  globalThis.WebSocket = originalSocket
})

test('uses a fresh JWT from the caller without sending cookies or a project key', async () => {
  let issued = 0
  const client = createChats({
    ...options,
    getJWT: async () => 'user-' + ++issued,
  })
  const requests = []
  globalThis.fetch = async (url, init) => {
    requests.push({ url: url.href, ...init })
    return Response.json({ enabled: true })
  }
  await client.status()
  await client.messages('room', { after: 'newest' })
  await client.send('room', 'مرحبا', { clientId: 'retry', replyTo: 'newest' })
  expect(requests[0].headers).toEqual({ 'X-Appwrite-Project': 'demo' })
  expect(requests[1].url).toBe(
    'https://api.example.com/v1/chats/room/messages?after=newest',
  )
  expect(requests[1].headers['X-Appwrite-JWT']).toBe('user-1')
  expect(requests[2].headers['X-Appwrite-JWT']).toBe('user-2')
  expect(JSON.parse(requests[2].body)).toEqual({
    text: 'مرحبا',
    clientId: 'retry',
    replyTo: 'newest',
  })
  for (const request of requests) {
    expect(request.credentials).toBe('omit')
    expect(request.redirect).toBe('error')
    expect(request.headers['X-Appwrite-Key']).toBeUndefined()
  }
})

test('sends a cookie for user sessions and propagates HTTP errors', async () => {
  const client = createChats(options)
  globalThis.fetch = async (url, init) => {
    expect(url.pathname).toBe('/v1/chats')
    expect(init.credentials).toBe('include')
    expect(init.headers['X-Appwrite-JWT']).toBeUndefined()
    return Response.json(
      { type: 'general_service_disabled', message: 'Paused' },
      { status: 403 },
    )
  }
  await expect(client.rooms()).rejects.toMatchObject({
    code: 403,
    type: 'general_service_disabled',
  })
})

test('invalid paths and missing user tokens fail before sending a request', async () => {
  expect(() =>
    createChats({ ...options, endpoint: 'http://api.example.com/v1' }),
  ).toThrow()
  const client = createChats({ ...options, getJWT: () => '' })
  expect(() => client.messages('..')).toThrow()
  expect(() => client.remove('room', '../settings', 1)).toThrow()
  await expect(client.rooms()).rejects.toThrow('JWT')
})

function mockSockets() {
  const sockets = []
  globalThis.WebSocket = class {
    frames = []
    constructor(url) {
      this.url = url
      sockets.push(this)
    }
    close() {
      this.closed = true
    }
    send(data) {
      this.frames.push(JSON.parse(data))
    }
    receive(type, data) {
      return this.onmessage?.({ data: JSON.stringify({ type, data }) })
    }
  }
  return sockets
}

test('authenticates inside WSS, subscribes to one room and stops on unsubscribe', async () => {
  const sockets = mockSockets()
  const client = createChats({ ...options, getJWT: () => 'user-token' })
  const events = []
  const ready = []
  const stop = client.subscribe((event) => events.push(event), {
    roomId: 'one',
    onReady: (state) => ready.push(state),
  })
  const [ws] = sockets
  expect(ws.url).toBe('wss://api.example.com/v1/realtime?project=demo')
  await ws.receive('connected', { user: null })
  expect(ws.frames).toEqual([
    { type: 'authentication', data: { jwt: 'user-token' } },
  ])
  await ws.receive('response', { to: 'authentication', success: true })
  expect(ws.frames[1]).toEqual({
    type: 'subscribe',
    data: [{ subscriptionId: 'chat', channels: ['chats.one'] }],
  })
  expect(ready).toEqual([])
  await ws.receive('response', { to: 'subscribe', success: true })
  expect(ready).toEqual([{ reconnected: false }])
  const event = {
    events: ['message.created'],
    channels: ['chats', 'chats.one'],
    timestamp: 'now',
    payload: { roomId: 'one', message: { id: 'm1' } },
  }
  await ws.receive('event', { ...event, payload: { roomId: 'other' } })
  await ws.receive('event', event)
  stop()
  await ws.receive('event', event)
  expect(ws.closed).toBe(true)
  expect(events).toEqual([
    { type: 'message.created', timestamp: 'now', ...event.payload },
  ])
})

test('uses the browser session for all rooms and stops on denial', async () => {
  const sockets = mockSockets()
  const errors = []
  const client = createChats(options)
  expect(() => client.subscribe(() => {}, { roomId: '*' })).toThrow()
  client.subscribe(() => {}, { onError: (e) => errors.push(e) })
  const [ws] = sockets
  await ws.receive('connected', { user: { $id: 'alice' } })
  expect(ws.frames[0].data[0].channels).toEqual(['chats'])
  await ws.receive('error', { code: 401, message: 'Denied' })
  expect(errors[0].code).toBe(401)
  expect(ws.closed).toBe(true)
})

test('reconnects with a fresh JWT and signals when to recover history', async () => {
  const sockets = mockSockets()
  const ready = []
  let n = 0
  const stop = createChats({
    ...options,
    getJWT: () => 'jwt-' + ++n,
  }).subscribe(() => {}, {
    onReady: ({ reconnected }) => ready.push(reconnected),
  })
  try {
    for (const index of [0, 1, 2]) {
      const ws = sockets[index]
      await ws.receive('connected', {})
      expect(ws.frames[0].data.jwt).toBe('jwt-' + (index + 1))
      await ws.receive('response', { to: 'authentication', success: true })
      await ws.receive('response', { to: 'subscribe', success: true })
      if (index < 2) {
        if (index === 0) ws.onclose({ code: 1006 })
        else await ws.receive('error', { code: 401 })
        await new Promise((resolve) => setTimeout(resolve, 1100))
      }
    }
    expect(ready).toEqual([false, true, true])
  } finally {
    stop()
  }
})

test('stopping while a JWT is being obtained never sends it', async () => {
  const sockets = mockSockets()
  const stop = createChats({
    ...options,
    getJWT: async () => 'late',
  }).subscribe(() => {})
  const pending = sockets[0].receive('connected', {})
  stop()
  await pending
  expect(sockets[0].frames).toEqual([])
})
