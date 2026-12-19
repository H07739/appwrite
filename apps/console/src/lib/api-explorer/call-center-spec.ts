import type {
  JsonValue,
  OpenApiOperation,
  OpenApiParameter,
  OpenApiSchema,
  OpenApiSpec,
} from './types'

export const CALL_CENTER_API_ID = 'support'
export const CALL_CENTER_OVERVIEW_OPERATION_ID = 'getSupportOverview'

type Auth = 'admin' | 'session' | 'project'

const otpGuide = [
  'Open Build → Customer support to manage accounts. Use `/support-agent/{projectId}` for employees and `/support/{projectId}` for customers on your Console host.',
  'An owner or administrator creates the agent with their name and email, phone number, or both. Employees sign in with a one-time code sent to a registered contact.',
  'In the agent workspace, search loaded conversations by subject, customer or agent and filter unassigned or claimed conversations. Quick replies are local to this browser, project and employee. Insert a template with `{{customer}}` or `{{agent}}`, review it, then select Send to post a normal message.',
  'Send `X-Appwrite-Project: <PROJECT_ID>` on each API request. For examples below, paths are relative to `/v1`.',
  'To request an email OTP, send `POST /account/tokens/email` with `{"userId":"unique()","email":"agent@example.com","supportAgent":true}`.',
  'To request a phone OTP, send `POST /account/tokens/phone` with `{"userId":"unique()","phone":"+12025550123","supportAgent":true}`. Use an international number and configure the project’s phone OTP provider.',
  'The self-hosted server administrator assigns an unused WAHA bridge by adding WhatsApp Web under the chosen project’s Messaging providers. Link the QR code and select the provider as the phone OTP default.',
  'In both cases, use the returned token `$id` as `tokenId` in `POST /account/sessions/token` with `{"tokenId":"<TOKEN_ID>","secret":"<OTP_CODE>"}`. Retain the project session cookie and confirm `employee: true` in this endpoint’s response.',
].join('\n\n')

const access: Record<Auth, string> = {
  admin:
    'Requires a project owner or administrator’s Console session cookie and the `X-Appwrite-Mode: admin` header.',
  session:
    'Requires a signed-in project session. For the Console staff view, use the Console session and `X-Appwrite-Mode: admin`.',
  project:
    'Provide the project ID header and the token ID returned by the phone OTP request.',
}

const sessionAuth = {
  admin: { Admin: [] },
  session: { ProjectSession: [] },
  project: { Project: [] },
}

const pathParameter = (
  name: string,
  description: string,
): OpenApiParameter => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string' },
})

const cursor = (description: string): OpenApiParameter => ({
  name: 'before',
  in: 'query',
  description,
  schema: { type: 'string' },
})

const conversationId = pathParameter(
  'conversationId',
  'ID returned when the conversation is created.',
)
const agentId = pathParameter(
  'agentId',
  'The agent ID returned by the accounts list.',
)
const legacyCenter: OpenApiSchema = {
  type: 'string',
  description:
    'Optional legacy center ID. Omit it for the project-wide workspace.',
}

function operation({
  id,
  summary,
  description,
  group,
  auth = 'session',
  parameters = [],
  properties,
  required = [],
  status = 200,
  example,
}: {
  id: string
  summary: string
  description: string
  group: string
  auth?: Auth
  parameters?: OpenApiParameter[]
  properties?: Record<string, OpenApiSchema>
  required?: string[]
  status?: number
  example?: JsonValue
}): OpenApiOperation {
  const exampleSection =
    example === undefined
      ? ''
      : '\n\n**Example response**\n\n```json\n' +
        JSON.stringify(example, null, 2) +
        '\n```'
  return {
    operationId: id,
    summary,
    description: description + '\n\n' + access[auth] + exampleSection,
    tags: [CALL_CENTER_API_ID],
    parameters:
      auth === 'admin'
        ? [
            ...parameters,
            {
              name: 'X-Appwrite-Mode',
              in: 'header',
              required: true,
              schema: { type: 'string', enum: ['admin'] },
            },
          ]
        : parameters,
    ...(properties && {
      requestBody: {
        required: required.length > 0,
        content: {
          'application/json': {
            schema: { type: 'object', properties, required },
          },
        },
      },
    }),
    responses: {
      [status]: {
        description: status === 204 ? 'No content' : 'Successful response',
        ...(example !== undefined && {
          content: { 'application/json': { example } },
        }),
      },
    },
    'x-appwrite': {
      group,
      method: id,
      documentationOnly: true,
      auth: sessionAuth[auth],
      platforms: ['server', 'client'],
    },
  }
}

const agent = {
  id: 'support_agent_id',
  name: 'Samira',
  email: 'agent@example.com',
  phone: null,
  enabled: true,
  centerId: '',
}
const room = {
  id: 'conversation-id',
  centerId: '',
  title: 'Order question',
  customer: 'Customer',
  agent: '',
  assigned: false,
  agentIsMe: false,
  updatedAt: '2026-01-01T12:00:00.000Z',
}
const message = {
  id: 'message-id',
  name: 'Samira',
  sender: 'agent',
  text: 'How can I help?',
  createdAt: '2026-01-01T12:00:00.000Z',
}

const paths: NonNullable<OpenApiSpec['paths']> = {
  '/support': {
    get: operation({
      id: CALL_CENTER_OVERVIEW_OPERATION_ID,
      summary: 'Call center setup and sign-in',
      group: 'Call center sign-in',
      description:
        otpGuide +
        '\n\n' +
        'This endpoint lists the visible conversations and returns `operator`, `employee`, `canManage`, and WebRTC `iceServers`. Customers see their own conversations. Active agents use the shared project queue, and assignment controls who can reply or start a call.',
      parameters: [
        { name: 'centerId', in: 'query', schema: legacyCenter },
        cursor(
          'Pass the previous response’s before cursor to get older conversations.',
        ),
      ],
      example: {
        name: 'Samira',
        operator: true,
        employee: true,
        canManage: false,
        iceServers: [],
        centers: [],
        conversations: [room],
        before: null,
      },
    }),
  },
  '/support/settings': {
    get: operation({
      id: 'getSupportCallSettings',
      summary: 'Read call settings',
      group: 'Call settings',
      auth: 'admin',
      description:
        'Read the project STUN and TURN server URLs and whether a TURN secret is set.',
      example: {
        stunUrl: 'stun:stun.example.com:19302',
        turnUrl: '',
        hasTurnSecret: false,
      },
    }),
    patch: operation({
      id: 'updateSupportCallSettings',
      summary: 'Update call settings',
      group: 'Call settings',
      auth: 'admin',
      description:
        'Set the project’s WebRTC relay settings. A blank TURN URL disables TURN. Supply a shared secret when setting a new TURN server.',
      properties: {
        stunUrl: { type: 'string' },
        turnUrl: { type: 'string' },
        turnSecret: { type: 'string', format: 'password' },
      },
      required: ['stunUrl', 'turnUrl'],
      example: {
        stunUrl: 'stun:stun.example.com:19302',
        turnUrl: 'turns:relay.example.com:5349',
        hasTurnSecret: true,
      },
    }),
  },
  '/support/phone-otp/{tokenId}/delivery': {
    get: operation({
      id: 'getSupportPhoneOtpDelivery',
      summary: 'Check phone code delivery',
      group: 'Call center sign-in',
      auth: 'project',
      description:
        'Check delivery after requesting a phone OTP. Status values include `pending`, `sent`, `failed`, `unconfirmed`, `unknown`, and `test`. A `sent` status means the configured provider accepted the send. Use the received code to finish sign-in.',
      parameters: [
        pathParameter(
          'tokenId',
          'The $id returned by the phone token request.',
        ),
      ],
      example: { status: 'pending' },
    }),
  },
  '/support/agents': {
    get: operation({
      id: 'listSupportAgents',
      summary: 'List call center agents',
      group: 'Call center accounts',
      auth: 'admin',
      description:
        'Lists the registered employees, their sign-in contacts and whether each account is enabled.',
      example: { agents: [agent] },
    }),
    post: operation({
      id: 'createSupportAgent',
      summary: 'Create a call center agent',
      group: 'Call center accounts',
      auth: 'admin',
      status: 201,
      description:
        'Creates a support-only account. Supply at least one registered sign-in contact. Share the agent sign-in link with the employee.',
      properties: {
        name: { type: 'string', example: 'Samira' },
        email: {
          type: 'string',
          format: 'email',
          nullable: true,
          description: 'Email address for OTP sign-in.',
        },
        phone: {
          type: 'string',
          nullable: true,
          description: 'International phone number for OTP sign-in.',
        },
        centerId: legacyCenter,
      },
      required: ['name'],
      example: agent,
    }),
  },
  '/support/agents/{agentId}': {
    patch: operation({
      id: 'updateSupportAgent',
      summary: 'Enable or disable an agent',
      group: 'Call center accounts',
      auth: 'admin',
      description:
        'Set `enabled` to false to block sign-in and revoke existing sessions and authentication tokens.',
      parameters: [agentId],
      properties: { enabled: { type: 'boolean' } },
      required: ['enabled'],
      example: { ...agent, enabled: false },
    }),
    delete: operation({
      id: 'deleteSupportAgent',
      summary: 'Delete a call center agent',
      group: 'Call center accounts',
      auth: 'admin',
      status: 204,
      description:
        'Deletes the support account and releases its assigned conversations. Conversation history remains available.',
      parameters: [agentId],
    }),
  },
  '/support/conversations': {
    post: operation({
      id: 'createSupportConversation',
      summary: 'Start a support conversation',
      group: 'Support conversations',
      status: 201,
      description:
        'A signed-in customer opens a conversation. Send the subject and first message, then use the returned `id` for subsequent requests.',
      properties: {
        title: { type: 'string', example: 'Order question' },
        message: {
          type: 'string',
          example: 'I have a question about my order.',
        },
        centerId: legacyCenter,
      },
      required: ['title', 'message'],
      example: room,
    }),
  },
  '/support/conversations/{conversationId}': {
    get: operation({
      id: 'getSupportConversation',
      summary: 'Read a conversation',
      group: 'Support conversations',
      description:
        'Returns messages, assignment and the current call state. A customer can only open their own conversations. Use the returned cursor to request earlier messages.',
      parameters: [
        conversationId,
        cursor('Pass the previous response’s before cursor.'),
      ],
      example: { ...room, messages: [message], call: null, before: null },
    }),
    patch: operation({
      id: 'updateSupportConversationAssignment',
      summary: 'Claim or release a conversation',
      group: 'Support conversations',
      description:
        'An agent can claim an available conversation with `assigned: true` or release their own with `assigned: false`. A conversation assigned to a different agent is locked.',
      parameters: [conversationId],
      properties: { assigned: { type: 'boolean' } },
      required: ['assigned'],
      example: { ...room, agent: 'Samira', assigned: true, agentIsMe: true },
    }),
  },
  '/support/conversations/{conversationId}/messages': {
    post: operation({
      id: 'createSupportMessage',
      summary: 'Send a support message',
      group: 'Support conversations',
      status: 201,
      description:
        'The customer or an authorized agent can post a message of up to 4,000 characters. The server returns the sender’s display name. An agent reply claims an available conversation.',
      parameters: [conversationId],
      properties: { message: { type: 'string', example: 'How can I help?' } },
      required: ['message'],
      example: message,
    }),
  },
  '/support/conversations/{conversationId}/call': {
    patch: operation({
      id: 'updateSupportCall',
      summary: 'Signal a voice or video call',
      group: 'Support calls',
      description: [
        'Use WebRTC in the browser over HTTPS and use `iceServers` from the support overview. Request microphone permission for audio calls and camera permission for video calls. This route exchanges signaling; media travels over the WebRTC connection.',
        'To invite the customer, the assigned agent or an agent claiming the conversation sends `operation: "invite"`, `media: "audio"` or `"video"`, and a browser-generated SDP offer in `sdp`.',
        'To answer, the customer reads the call offer from the conversation, applies it to the peer connection and sends `operation: "answer"`, the call ID and their SDP answer. Read the conversation to get the answer on the agent side.',
        'To end the call, the customer or assigned agent sends `operation: "end"` and `callId`. The returned `call` is null.',
      ].join('\n\n'),
      parameters: [conversationId],
      properties: {
        operation: { type: 'string', enum: ['invite', 'answer', 'end'] },
        callId: {
          type: 'string',
          description: 'Required when answering or ending a call.',
        },
        media: { type: 'string', enum: ['audio', 'video'], default: 'audio' },
        sdp: {
          type: 'string',
          description: 'Browser-generated offer or answer.',
        },
      },
      required: ['operation'],
      example: { call: null },
    }),
  },
}

export function addCallCenterToSpec(spec: OpenApiSpec): OpenApiSpec {
  const merged = { ...spec.paths }
  for (const [path, methods] of Object.entries(paths)) {
    merged[path] = { ...merged[path], ...methods }
  }
  return {
    ...spec,
    tags: [
      ...(spec.tags?.filter((tag) => tag.name !== CALL_CENTER_API_ID) ?? []),
      {
        name: CALL_CENTER_API_ID,
        description:
          'Manage support employees, customer conversations, and WebRTC calls.',
      },
    ],
    paths: merged,
  }
}
