import type { SupportRoom } from './api'

export type ReplyTemplate = { title: string; text: string }

export function readReplies(raw: string | null): ReplyTemplate[] {
  if (!raw) return []
  try {
    const items: unknown = JSON.parse(raw)
    if (!Array.isArray(items)) return []
    return items.filter(
      (item): item is ReplyTemplate =>
        typeof item?.title === 'string' &&
        item.title.trim().length > 0 &&
        item.title.length <= 80 &&
        typeof item.text === 'string' &&
        item.text.trim().length > 0 &&
        item.text.length <= 4000,
    )
  } catch {
    return []
  }
}

export function appendReply(
  draft: string,
  template: string,
  customer: string,
  agent: string,
) {
  const reply = template.replace(
    /\{\{(customer|agent)\}\}/g,
    (_, key: string) => (key === 'customer' ? customer : agent),
  )
  const message = draft ? draft + '\n' + reply : reply
  return message.length <= 4000 ? message : null
}

export function filterRooms(rooms: SupportRoom[], term: string, queue: string) {
  const normalized = (s: string) =>
    s
      .normalize('NFKD')
      .replace(/[\p{M}ـ]/gu, '')
      .toLowerCase()
  const tokens = normalized(term.trim()).split(/\s+/)
  return rooms.filter((room) => {
    if (queue === 'mine' && !room.agentIsMe) return false
    if (queue === 'waiting' && room.assigned) return false
    const text = normalized([room.title, room.customer, room.agent].join(' '))
    return tokens.every((token) => text.includes(token))
  })
}
