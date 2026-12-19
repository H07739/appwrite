import { afterEach, expect, test } from 'bun:test'
import { createChats } from '../../src/lib/chats/appwrite-chats.mjs'

const original = globalThis.fetch
const options = { endpoint: 'https://api.example.com/v1/', projectId: 'demo' }

afterEach(() => {
  globalThis.fetch = original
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
