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
    : 'Use an authenticated non-anonymous project user session while chats are enabled. Owners and administrators can use a Console session with X-Appwrite-Mode: admin for separate team conversations. Support accounts cannot use this service.'

  return {
    operationId,
    summary,
    description:
      description +
      ' ' +
      authDescription +
      ' Send the project ID in X-Appwrite-Project. API keys and JWTs are not accepted.',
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
      auth: admin ? { Admin: [] } : { ProjectSession: [] },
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
          'Private and group conversations for signed-in app users and the project team.',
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
          'Get chat settings and team contacts',
          'Read the user chat setting, its revision, and up to 100 eligible team contacts. User chats start disabled.',
          'Chat settings',
          object({
            ...settings.properties,
            contacts: array(person),
          }),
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
          'List conversations for the signed-in account. When more is true, use the last room ID to request the next page.',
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
          'Read the conversation and its messages. When more is true, use the oldest message ID in this page to load earlier messages. Use view=starred without a cursor for your starred messages, most recently starred first. Edits are reflected and deleted messages are removed.',
          'Messages',
          object({ room, messages: array(message), more: boolean }),
          [
            roomId,
            cursor('Oldest message ID from the previous page.'),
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
