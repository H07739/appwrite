// Standalone REST client for this Appwrite fork. Requires fetch, URL and Web Crypto.
// Use one instance per signed-in user. Leave getJWT unset for a browser session.
export function createChats({ endpoint, projectId, getJWT }) {
  const base = new URL(endpoint)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)
  if (
    (base.protocol !== 'https:' && !(base.protocol === 'http:' && local)) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    !projectId
  )
    throw new TypeError('Use a trusted HTTPS Appwrite endpoint and project ID.')
  base.pathname = base.pathname.replace(/\/+$/, '') + '/chats'

  function id(value) {
    if (
      typeof value !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,35}$/.test(value)
    )
      throw new TypeError('Invalid Appwrite ID.')
    return value
  }

  async function request(method, path, { body, query, signal } = {}) {
    const url = new URL(base.href + path)
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, value)
    }
    const headers = { 'X-Appwrite-Project': projectId }
    if (body) headers['Content-Type'] = 'application/json'
    const publicStatus = path === '/status'
    if (!publicStatus && getJWT) {
      const token = await getJWT()
      if (typeof token !== 'string' || !token.trim())
        throw new TypeError('A current user JWT is required.')
      headers['X-Appwrite-JWT'] = token
    }
    const response = await fetch(url, {
      method,
      signal,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: getJWT || publicStatus ? 'omit' : 'include',
      redirect: 'error',
      cache: 'no-store',
    })
    const data = await response.json().catch(() => null)
    if (!response.ok || !data) {
      throw Object.assign(
        new Error(data?.message || 'Chat API request failed.'),
        {
          code: response.status,
          type: data?.type ?? 'chat_request_failed',
        },
      )
    }
    return data
  }

  const messages = (roomId) => '/' + id(roomId) + '/messages'
  return {
    status: () => request('GET', '/status'),
    rooms: ({ cursor, signal } = {}) =>
      request('GET', '', { query: { cursor }, signal }),
    direct: (userId) =>
      request('POST', '', {
        body: { kind: 'direct', memberIds: [id(userId)] },
      }),
    group: (title, memberIds) =>
      request('POST', '', {
        body: { kind: 'group', title, memberIds: memberIds.map(id) },
      }),
    messages: (roomId, { cursor, after, view, signal } = {}) =>
      request('GET', messages(roomId), {
        query: { cursor, after, view },
        signal,
      }),
    // Persist a clientId before sending if the caller may need to retry.
    send: (roomId, text, { clientId = crypto.randomUUID(), replyTo } = {}) =>
      request('POST', messages(roomId), {
        body: { text, clientId: id(clientId), replyTo },
      }),
    edit: (roomId, messageId, text, revision) =>
      request('PATCH', messages(roomId) + '/' + id(messageId), {
        body: { action: 'edit', value: text, revision },
      }),
    remove: (roomId, messageId, revision) =>
      request('PATCH', messages(roomId) + '/' + id(messageId), {
        body: { action: 'delete', revision },
      }),
    react: (roomId, messageId, emoji) =>
      request('PATCH', messages(roomId) + '/' + id(messageId), {
        body: { action: 'react', value: emoji },
      }),
    // For read/star/unstar use the message ID. For other actions use true/false.
    update: (roomId, action, value) =>
      request('PATCH', '/' + id(roomId), {
        body: {
          action,
          value: typeof value === 'boolean' ? (value ? '1' : '0') : value,
        },
      }),
  }
}
