import type { Client } from '@appwrite.io/console'

export type SupportCenter = { id: string; name: string }
export type SupportRoom = {
  id: string
  centerId: string
  title: string
  customer: string
  agent: string
  assigned: boolean
  agentIsMe: boolean
  updatedAt: string
  incoming?: boolean
}
export type SupportMedia = 'audio' | 'video'
export type SupportCall = {
  id: string
  state: 'ringing' | 'connected'
  media: SupportMedia
  offer: string
  answer: string | null
}
export type SupportMessage = {
  id: string
  name: string
  sender: 'agent' | 'customer'
  text: string
  createdAt: string
}
export type SupportOverview = {
  name: string
  operator: boolean
  canManage: boolean
  employee: boolean
  iceServers: RTCIceServer[]
  centers: SupportCenter[]
  conversations: SupportRoom[]
  before: string | null
}
export type Conversation = SupportRoom & {
  messages: SupportMessage[]
  before: string | null
  call?: SupportCall | null
}

export function supportApi<T>(
  client: Client,
  method: 'get' | 'post' | 'patch',
  path = '',
  data?: Record<string, string | boolean>,
): Promise<T> {
  return client.call(
    method,
    new URL(client.config.endpoint + '/support' + path),
    {
      'content-type': 'application/json',
      'X-Appwrite-Project': client.config.project,
    },
    data,
  )
}

export function conversationPath(id: string) {
  return '/conversations/' + encodeURIComponent(id)
}
