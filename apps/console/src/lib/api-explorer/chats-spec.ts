import type {
  JsonValue,
  OpenApiOperation,
  OpenApiParameter,
  OpenApiSchema,
  OpenApiSpec,
} from './types'

export const CHATS_API_ID = 'chats'

function object(
  properties: Record<string, OpenApiSchema>,
  required = Object.keys(properties),
): OpenApiSchema {
  return { type: 'object', properties, required }
}

function array(items: OpenApiSchema): OpenApiSchema {
  return { type: 'array', items }
}

const string: OpenApiSchema = { type: 'string' }
const boolean: OpenApiSchema = { type: 'boolean' }
const date: OpenApiSchema = { type: 'string', format: 'date-time' }
const revision: OpenApiSchema = { type: 'integer', example: 1 }
const kind: OpenApiSchema = { type: 'string', enum: ['direct', 'group'] }
const person = object({ id: string, name: string })
const message = object({
  id: string,
  senderId: string,
  text: string,
  replyTo: string,
  reactions: array(object({ emoji: string, userIds: array(string) })),
  createdAt: date,
  updatedAt: date,
  deleted: boolean,
  edited: boolean,
  revision,
})
const room = object({
  id: string,
  kind,
  title: string,
  members: array(person),
  lastMessage: { ...message, nullable: true },
  updatedAt: date,
  unread: { type: 'integer', minimum: 0 },
  starredIds: {
    ...array(string),
    description: 'Message IDs starred by this viewer only.',
  },
  pinned: boolean,
  archived: boolean,
  blockedByMe: boolean,
  canSend: boolean,
  muted: boolean,
  typing: {
    ...array(string),
    description: 'IDs of members currently typing.',
  },
  readBy: {
    ...array(string),
    description: 'IDs of members who have read through the latest message.',
  },
})
const settings = object({ enabled: boolean, revision })

const roomId: OpenApiParameter = {
  name: 'roomId',
  in: 'path',
  required: true,
  schema: { type: 'string', example: 'room-id' },
}
const messageId: OpenApiParameter = {
  ...roomId,
  name: 'messageId',
  schema: { type: 'string', example: 'message-id' },
}
const adminMode: OpenApiParameter = {
  name: 'X-Appwrite-Mode',
  in: 'header',
  required: true,
  schema: { type: 'string', enum: ['admin'] },
}

function cursor(description: string): OpenApiParameter {
  return { name: 'cursor', in: 'query', description, schema: string }
}

function body(schema: OpenApiSchema): OpenApiOperation['requestBody'] {
  return { required: true, content: { 'application/json': { schema } } }
}

function operation(
  operationId: string,
  summary: string,
  description: string,
  group: 'Conversations' | 'Messages' | 'Chat settings',
  response: OpenApiSchema,
  parameters: OpenApiParameter[] = [],
): OpenApiOperation {
  const admin = group === 'Chat settings'
  const authDescription = admin
    ? 'Requires an owner or administrator Console session with X-Appwrite-Mode: admin.'
    : 'Use a signed-in project user session or X-Appwrite-JWT from POST /account/jwts with an active session. When sending a JWT, omit cookies. Console, support and anonymous accounts cannot use conversation routes.'

  return {
    operationId,
    summary,
    description:
      description +
      ' ' +
      authDescription +
      ' Send the project ID in X-Appwrite-Project. Project API keys are not accepted.',
    tags: [CHATS_API_ID],
    parameters: admin ? [adminMode, ...parameters] : parameters,
    responses: {
      200: {
        description: summary,
        content: { 'application/json': { schema: response as JsonValue } },
      },
    },
    'x-appwrite': {
      method: operationId,
      group,
      documentationOnly: true,
      auth: admin ? { Admin: [] } : { ProjectSession: [], JWT: [] },
      platforms: admin ? ['server'] : ['client', 'server'],
    },
  }
}

export function addChatsToSpec(spec: OpenApiSpec): OpenApiSpec {
  return {
    ...spec,
    tags: [
      ...(spec.tags?.filter(({ name }) => name !== CHATS_API_ID) ?? []),
      {
        name: CHATS_API_ID,
        description:
          'Direct and group conversations for signed-in application users. Manage access with PUT /chats/settings as a project administrator.',
      },
    ],
    paths: {
      ...spec.paths,
      '/chats/status': {
        get: {
          operationId: 'getUserChatStatus',
          summary: 'Check user chat availability',
          description:
            'Send X-Appwrite-Project before sign-in. Only the enabled flag is public.',
          tags: [CHATS_API_ID],
          parameters: [],
          responses: {
            200: {
              description: 'User chat availability',
              content: {
                'application/json': { schema: object({ enabled: boolean }) },
              },
            },
          },
          'x-appwrite': {
            method: 'getUserChatStatus',
            platforms: ['client', 'server'],
            group: 'Conversations',
            documentationOnly: true,
            auth: {},
          },
        },
      },
      '/chats/settings': {
        get: operation(
          'getChatSettings',
          'Get chat API settings',
          'Read the project chat setting and revision. Chat access starts disabled.',
          'Chat settings',
          settings,
        ),
        put: {
          ...operation(
            'updateChatSettings',
            'Enable or disable user chats',
            'Send the revision from Get chat settings. Update your copy of settings if another administrator has changed them.',
            'Chat settings',
            settings,
          ),
          requestBody: body({
            ...settings,
            example: { enabled: true, revision: 0 },
          }),
        },
      },
      '/chats': {
        get: operation(
          'listChatRooms',
          'List conversations',
          'List conversations for the signed-in account. For live updates connect to wss://HOST/v1/realtime?project=PROJECT_ID with a project session. After connected, send {"type":"subscribe","data":[{"subscriptionId":"chat","channels":["chats"]}]}. With a user JWT, send {"type":"authentication","data":{"jwt":"USER_JWT"}} first and wait for authentication success. Use chats.ROOM_ID to listen to one room. Read data.events[0] and data.payload from event frames. When more is true, use the last room ID to request the next page.',
          'Conversations',
          object({ rooms: array(room), more: boolean }),
          [cursor('Last room ID from the previous page.')],
        ),
        post: {
          ...operation(
            'createChatRoom',
            'Start a conversation',
            'Start a direct or group conversation. Pass one other member ID for a direct conversation, or 1 to 29 other member IDs and a 1 to 80 character title for a group. Member IDs must be distinct and must exclude your own ID.',
            'Conversations',
            room,
          ),
          requestBody: body({
            ...object(
              {
                kind,
                title: { type: 'string', description: 'Required for a group.' },
                memberIds: array(string),
              },
              ['kind', 'memberIds'],
            ),
            example: { kind: 'direct', memberIds: ['other-member-id'] },
          }),
        },
      },
      '/chats/{roomId}': {
        patch: {
          ...operation(
            'updateChatRoom',
            'Update conversation activity or preferences',
            'Set typing, pin, mute, or archive to "1" or "0". With read, pass the last seen message ID as value. Block or unblock direct messages using block and "1" or "0". Sending, editing, reacting and typing stop for both users while either block is active. Use leave with "1" to permanently leave a group. Other participants keep existing messages. With star or unstar, pass a message ID. Each member can privately star up to 20 messages per conversation.',
            'Conversations',
            room,
            [roomId],
          ),
          requestBody: body({
            ...object({
              action: {
                type: 'string',
                enum: [
                  'typing',
                  'read',
                  'pin',
                  'mute',
                  'archive',
                  'block',
                  'leave',
                  'star',
                  'unstar',
                ],
              },
              value: {
                type: 'string',
                description:
                  '"1" or "0", or a message ID for read, star or unstar.',
              },
            }),
            example: { action: 'read', value: 'message-id' },
          }),
        },
      },
      '/chats/{roomId}/messages': {
        get: operation(
          'listChatMessages',
          'List messages',
          'Subscribe to chats.ROOM_ID over Appwrite Realtime WebSocket for message.created, message.updated, message.deleted, message.reaction, message.read and user.typing. On reconnect, recover missing messages with after. Read up to 40 messages in chronological order. Use cursor for older history or after for newer messages. When more is true, continue with the first ID for older history or the last ID for newer messages. The after parameter returns new messages only. Reload history for edits, reactions and deletions. Use view=starred without pagination to see your private stars, newest star first.',
          'Messages',
          object({ room, messages: array(message), more: boolean }),
          [
            roomId,
            cursor('Oldest message ID from the previous page.'),
            {
              name: 'after',
              in: 'query',
              description:
                'Newest message ID already received. Cannot be combined with cursor or view=starred.',
              schema: string,
            },
            {
              name: 'view',
              in: 'query',
              required: false,
              schema: { type: 'string', enum: ['all', 'starred'] },
            },
          ],
        ),
        post: {
          ...operation(
            'sendChatMessage',
            'Send a message',
            'Send 1 to 4,000 characters. Use a unique client ID of up to 36 characters and reuse it if you retry the same send. Include a message ID from this conversation to reply to it.',
            'Messages',
            message,
            [roomId],
          ),
          requestBody: body({
            ...object(
              {
                text: string,
                replyTo: {
                  type: 'string',
                  description: 'Message ID to reply to.',
                },
                clientId: {
                  type: 'string',
                  description: 'Unique client ID, up to 36 characters.',
                },
              },
              ['text', 'clientId'],
            ),
            example: {
              text: 'Hello!',
              clientId: '6e094b11-4472-46fb-a6d0-9b6905668e6d',
            },
          }),
        },
      },
      '/chats/{roomId}/messages/{messageId}': {
        patch: {
          ...operation(
            'updateChatMessage',
            'Edit, delete, or react to a message',
            'Provide the current message revision for edit or delete. With edit, pass 1 to 4,000 characters of new text. With react, pass one supported emoji or an empty string to remove your reaction.',
            'Messages',
            message,
            [roomId, messageId],
          ),
          requestBody: body({
            ...object(
              {
                action: { type: 'string', enum: ['edit', 'delete', 'react'] },
                value: {
                  type: 'string',
                  description:
                    'New text for edit, or one of ❤️ 👍 😂 😮 😢 🙏 🔥 for react. Use an empty string to clear your reaction.',
                },
                revision: {
                  ...revision,
                  description:
                    'Latest message revision. Required for edit or delete.',
                },
              },
              ['action'],
            ),
            example: { action: 'react', value: '👍' },
          }),
        },
      },
    },
  }
}

export function chatWebSocketUrl(endpoint: string, projectId: string) {
  const url = new URL(endpoint)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  url.pathname = url.pathname.replace(/\/+$/, '') + '/realtime'
  url.search = new URLSearchParams({ project: projectId }).toString()
  url.hash = ''
  url.username = url.password = ''
  return url.href
}

// Export the app-facing subset of the same operations displayed by Playground.
// Never bundle Console capabilities, session values or credentials in this file.
export function chatOpenApi(endpoint: string, projectId: string) {
  const api = new URL(endpoint)
  const spec = addChatsToSpec({})
  const paths: NonNullable<OpenApiSpec['paths']> = {}
  for (const [path, methods] of Object.entries(spec.paths ?? {})) {
    for (const [method, operation] of Object.entries(methods)) {
      const { 'x-appwrite': extension, ...rest } = operation
      if (!extension?.platforms?.includes('client')) continue
      paths[path] ??= {}
      paths[path][method] = {
        ...rest,
        parameters: [
          {
            name: 'X-Appwrite-Project',
            in: 'header',
            required: true,
            schema: { type: 'string', example: projectId, default: projectId },
          },
          ...(rest.parameters ?? []),
        ],
        security:
          path === '/chats/status'
            ? []
            : [{ UserJWT: [] }, { ProjectSession: [] }],
        responses: {
          ...rest.responses,
          400: { description: 'Invalid request or pagination parameters.' },
          401: { description: 'User session required or interaction blocked.' },
          403: { description: 'Chat API paused.' },
          404: { description: 'Conversation or message unavailable.' },
          409: {
            description:
              'Stale revision. Read the latest version before retrying.',
          },
          429: { description: 'Request rate exceeded.' },
        },
      }
    }
  }
  return {
    openapi: '3.0.3',
    info: { title: 'Appwrite Chat API', version: '1.1.0' },
    'x-appwrite-realtime': {
      url: chatWebSocketUrl(endpoint, projectId),
      authentication:
        'Use a project session cookie or send the authentication frame after connected and wait for success before subscribing.',
      authenticate: { type: 'authentication', data: { jwt: 'USER_JWT' } },
      subscribe: {
        type: 'subscribe',
        data: [{ subscriptionId: 'chat', channels: ['chats'] }],
      },
      channels: ['chats', 'chats.{roomId}'],
      events: [
        'room.created',
        'message.created',
        'message.updated',
        'message.deleted',
        'message.reaction',
        'message.read',
        'user.typing',
        'member.left',
      ],
      delivery:
        'Read data.events[0] and data.payload (roomId, actorId and event fields). Subscribe before fetching history. Deduplicate by message.id and use after to catch up on reconnect.',
    },
    servers: [{ url: api.origin + api.pathname.replace(/\/+$/, '') }],
    components: {
      securitySchemes: {
        UserJWT: { type: 'apiKey', in: 'header', name: 'X-Appwrite-JWT' },
        ProjectSession: {
          type: 'apiKey',
          in: 'cookie',
          name: 'a_session_' + projectId,
        },
      },
    },
    paths,
  }
}
