import type { Client } from '@appwrite.io/console'

export type Person = { id: string; name: string }
export type Message = {
  id: string
  senderId: string
  text: string
  replyTo: string
  reactions: Array<{ emoji: string; userIds: string[] }>
  createdAt: string
  updatedAt: string
  deleted: boolean
  edited: boolean
  revision: number
}
export type Room = {
  id: string
  kind: 'direct' | 'group'
  title: string
  members: Person[]
  lastMessage: Message | null
  updatedAt: string
  unread: number
  starredIds: string[]
  pinned: boolean
  archived: boolean
  blockedByMe: boolean
  canSend: boolean
  muted: boolean
  typing: string[]
  readBy: string[]
}
export type ChatSettings = { enabled: boolean; revision: number }
export type ChatApi = {
  rooms(cursor?: string): Promise<{ rooms: Room[]; more: boolean }>
  create(kind: Room['kind'], title: string, memberIds: string[]): Promise<Room>
  messages(
    roomId: string,
    cursor?: string,
    view?: 'all' | 'starred',
  ): Promise<{ room: Room; messages: Message[]; more: boolean }>
  send(
    roomId: string,
    text: string,
    replyTo: string,
    clientId: string,
  ): Promise<Message>
  change(
    roomId: string,
    messageId: string,
    action: 'edit' | 'delete' | 'react',
    value: string,
    revision: number,
  ): Promise<Message>
  update(
    roomId: string,
    action:
      | 'read'
      | 'typing'
      | 'pin'
      | 'archive'
      | 'mute'
      | 'block'
      | 'leave'
      | 'star'
      | 'unstar',
    value: string,
  ): Promise<Room>
}

export function chatApi(client: Client): ChatApi & {
  status(): Promise<{ enabled: boolean }>
  settings(): Promise<ChatSettings & { contacts: Person[] }>
  configure(values: ChatSettings): Promise<ChatSettings>
} {
  const base = client.config.endpoint + '/chats'
  const project = client.config.project
  function request<T>(
    method: 'get' | 'post' | 'put' | 'patch',
    path: string,
    data: Record<string, unknown> = {},
  ): Promise<T> {
    return client.call(
      method,
      new URL(base + path),
      {
        'X-Appwrite-Project': project,
        'content-type': 'application/json',
      },
      data,
    )
  }
  const roomPath = (id: string) => '/' + encodeURIComponent(id)
  const messagesPath = (id: string) => roomPath(id) + '/messages'
  return {
    status: () => request('get', '/status'),
    settings: () => request('get', '/settings'),
    configure: (values) => request('put', '/settings', values),
    rooms: (cursor) => request('get', '', cursor ? { cursor } : {}),
    create: (kind, title, memberIds) =>
      request('post', '', { kind, title, memberIds }),
    messages: (roomId, cursor, view) =>
      request(
        'get',
        messagesPath(roomId),
        view === 'starred' ? { view } : cursor ? { cursor } : {},
      ),
    send: (roomId, text, replyTo, clientId) =>
      request('post', messagesPath(roomId), { text, replyTo, clientId }),
    change: (roomId, messageId, action, value, revision) =>
      request(
        'patch',
        messagesPath(roomId) + '/' + encodeURIComponent(messageId),
        { action, value, revision },
      ),
    update: (roomId, action, value) =>
      request('patch', roomPath(roomId), { action, value }),
  }
}
