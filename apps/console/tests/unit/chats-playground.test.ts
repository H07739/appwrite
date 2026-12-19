import { describe, expect, test } from 'bun:test'
import {
  addChatsToSpec,
  chatOpenApi,
  CHATS_API_ID,
} from '../../src/lib/api-explorer/chats-spec'
import type {
  OpenApiOperation,
  OpenApiSchema,
} from '../../src/lib/api-explorer/types'

function requestSchema(operation: OpenApiOperation): OpenApiSchema {
  return operation.requestBody!.content!['application/json'].schema!
}

function responseSchema(operation: OpenApiOperation): OpenApiSchema {
  const response = operation.responses?.['200'] as {
    content: Record<string, { schema: OpenApiSchema }>
  }
  return response.content['application/json'].schema
}

describe('chats Playground spec', () => {
  const existing = {
    tags: [{ name: 'account' }, { name: CHATS_API_ID }],
    paths: { '/account': { get: { operationId: 'getAccount' } } },
  }
  const spec = addChatsToSpec(existing)
  const paths = spec.paths!

  test('adds a single Chats service without changing existing services', () => {
    expect(CHATS_API_ID).toBe('chats')
    expect(spec.tags?.map(({ name }) => name)).toEqual(['account', 'chats'])
    expect(paths['/account']).toEqual(existing.paths['/account'])
    expect(addChatsToSpec(spec)).toEqual(spec)
    expect(Object.keys(existing.paths)).toEqual(['/account'])
  })

  test('documents all routes with session-based authorization', () => {
    const chatPaths = Object.fromEntries(
      Object.entries(paths)
        .filter(([path]) => path.startsWith('/chats'))
        .map(([path, operations]) => [path, Object.keys(operations)]),
    )
    expect(chatPaths).toEqual({
      '/chats/status': ['get'],
      '/chats/settings': ['get', 'put'],
      '/chats': ['get', 'post'],
      '/chats/{roomId}': ['patch'],
      '/chats/{roomId}/messages': ['get', 'post'],
      '/chats/{roomId}/messages/{messageId}': ['patch'],
    })
    for (const path of Object.keys(chatPaths)) {
      if (path === '/chats/status') {
        expect(
          Object.keys(responseSchema(paths[path].get!).properties!),
        ).toEqual(['enabled'])
        expect(paths[path].get?.['x-appwrite']?.auth).toEqual({})
        continue
      }
      const settings = path === '/chats/settings'
      for (const operation of Object.values(paths[path])) {
        expect(operation.tags).toEqual(['chats'])
        expect(operation.responses?.['200']).toBeDefined()
        expect(operation['x-appwrite']?.documentationOnly).toBe(true)
        expect(operation['x-appwrite']?.auth).toEqual(
          settings ? { Admin: [] } : { ProjectSession: [], JWT: [] },
        )
        expect(operation['x-appwrite']?.platforms).toEqual(
          settings ? ['server'] : ['client', 'server'],
        )
        expect(operation.description).toContain('X-Appwrite-Project')
        expect(operation.description).toContain(
          settings ? 'X-Appwrite-Mode: admin' : 'X-Appwrite-JWT',
        )
      }
    }
  })

  test('exposes only the enable flag and revision in admin settings', () => {
    const { get, put } = paths['/chats/settings']
    for (const operation of [get, put]) {
      expect(operation.parameters).toContainEqual(
        expect.objectContaining({
          name: 'X-Appwrite-Mode',
          in: 'header',
          required: true,
        }),
      )
    }
    expect(Object.keys(responseSchema(get).properties!)).toEqual([
      'enabled',
      'revision',
    ])
    expect(
      paths['/chats/{roomId}/messages'].get.parameters?.find(
        ({ name }) => name === 'after',
      )?.in,
    ).toBe('query')
    expect(responseSchema(put).required).toEqual(['enabled', 'revision'])
    expect(requestSchema(put).required).toEqual(['enabled', 'revision'])
  })

  test('describes room and message pagination and the shared response models', () => {
    const rooms = paths['/chats'].get
    const messages = paths['/chats/{roomId}/messages'].get
    expect(
      rooms.parameters?.find(({ name }) => name === 'cursor')?.description,
    ).toContain('Last room ID')
    expect(
      messages.parameters?.find(({ name }) => name === 'cursor')?.description,
    ).toContain('Oldest message ID')
    expect(
      messages.parameters?.find(({ name }) => name === 'view')?.schema?.enum,
    ).toEqual(['all', 'starred'])
    const room = responseSchema(rooms).properties?.rooms.items
    const message = responseSchema(messages).properties?.messages.items
    expect(responseSchema(rooms).required).toEqual(['rooms', 'more'])
    expect(responseSchema(messages).required).toEqual([
      'room',
      'messages',
      'more',
    ])
    expect(room).toEqual(responseSchema(paths['/chats'].post))
    expect(room?.properties?.lastMessage).toEqual({
      ...message,
      nullable: true,
    })
    expect(message?.properties?.createdAt).toEqual({
      type: 'string',
      format: 'date-time',
    })
    expect(message?.properties?.reactions.items?.required).toEqual([
      'emoji',
      'userIds',
    ])
  })

  test('marks always-required fields and explains action-dependent ones', () => {
    const create = requestSchema(paths['/chats'].post)
    const send = requestSchema(paths['/chats/{roomId}/messages'].post)
    const room = requestSchema(paths['/chats/{roomId}'].patch)
    const message = requestSchema(
      paths['/chats/{roomId}/messages/{messageId}'].patch,
    )

    expect(create.required).toEqual(['kind', 'memberIds'])
    expect(create.properties?.kind.enum).toEqual(['direct', 'group'])
    expect(create.properties?.title.description).toContain(
      'Required for a group',
    )
    expect(send.required).toEqual(['text', 'clientId'])
    expect(room.required).toEqual(['action', 'value'])
    expect(room.properties?.action.enum).toEqual([
      'typing',
      'read',
      'pin',
      'mute',
      'archive',
      'block',
      'leave',
      'star',
      'unstar',
    ])
    expect(message.required).toEqual(['action'])
    expect(message.properties?.action.enum).toEqual(['edit', 'delete', 'react'])
    expect(message.properties?.revision.description).toContain(
      'Required for edit or delete',
    )
    expect(message.properties?.value.description).toContain(
      '❤️ 👍 😂 😮 😢 🙏 🔥',
    )
  })
})

test('exports seven project user operations without admin routes or credentials', () => {
  const api = chatOpenApi(
    'https://example.com/v1/?debug=private',
    'project-one',
  )
  expect(api.servers).toEqual([{ url: 'https://example.com/v1' }])
  expect(api.paths['/chats/settings']).toBeUndefined()
  expect(api.paths['/chats/status'].get.security).toEqual([])
  expect(Object.values(api.paths).flatMap(Object.keys)).toHaveLength(7)
  expect(api.paths['/chats'].post.security).toEqual([
    { UserJWT: [] },
    { ProjectSession: [] },
  ])
  expect(JSON.stringify(api)).not.toContain('X-Appwrite-Mode')
  expect(api.paths['/chats'].get.parameters?.[0].schema?.example).toBe(
    'project-one',
  )
})

test('documents private realtime channels without putting credentials in the URL', () => {
  const api = chatOpenApi('https://example.com/v1/?debug=private', 'demo')
  const realtime = api['x-appwrite-realtime']
  expect(realtime.url).toBe('wss://example.com/v1/realtime?project=demo')
  expect(realtime.channels).toEqual(['chats', 'chats.{roomId}'])
  expect(realtime.events).toContain('message.created')
  expect(api.paths['/chats'].get.description).toContain('wss://')
  expect(api.paths['/chats/{roomId}/messages'].get.description).toContain(
    'chats.ROOM_ID',
  )
})
