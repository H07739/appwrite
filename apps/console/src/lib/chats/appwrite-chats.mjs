// Standalone REST and WebSocket client for this Appwrite fork. Requires fetch, URL and Web Crypto.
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

  async function userJWT() {
    const token = await getJWT()
    if (typeof token !== 'string' || !token.trim())
      throw new TypeError('A current user JWT is required.')
    return token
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
      headers['X-Appwrite-JWT'] = await userJWT()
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

  // One socket per subscription. Omit roomId to follow all of this user's rooms.
  function subscribe(onEvent, { roomId, onReady, onError } = {}) {
    if (typeof onEvent !== 'function')
      throw new TypeError('An event callback is required.')
    const channel = roomId === undefined ? 'chats' : 'chats.' + id(roomId)
    const url = new URL(base)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.pathname = url.pathname.replace(/\/chats$/, '/realtime')
    url.searchParams.set('project', projectId)
    let stopped = false
    let readyBefore = false
    let attempts = 0
    let socket, retry, heartbeat, watchdog

    function cleanup() {
      clearTimeout(retry)
      clearInterval(heartbeat)
      clearTimeout(watchdog)
      if (socket) {
        socket.onmessage = socket.onclose = socket.onerror = null
        socket.close()
        socket = undefined
      }
    }
    function stop() {
      stopped = true
      cleanup()
    }
    function fail(error, retryable = true) {
      if (stopped) return
      cleanup()
      if (retryable) {
        const backoff = Math.min(30000, 1000 * 2 ** attempts++)
        retry = setTimeout(connect, backoff * (0.75 + Math.random() / 4))
      } else stop()
      onError?.(error)
    }
    function connect() {
      if (stopped) return
      try {
        socket = new WebSocket(url.href)
      } catch (error) {
        fail(error, false)
        return
      }
      const ws = socket
      let phase = 'connected'
      const send = (type, data) => ws.send(JSON.stringify({ type, data }))
      const timeout = () => fail(new Error('Chat WebSocket timed out.'))
      watchdog = setTimeout(timeout, 20000)
      function listen() {
        phase = 'subscribe'
        send('subscribe', [{ subscriptionId: 'chat', channels: [channel] }])
      }
      ws.onclose = ({ code }) =>
        fail(Object.assign(new Error('Chat WebSocket closed.'), { code }))
      ws.onerror = () => fail(new Error('Chat WebSocket connection failed.'))
      ws.onmessage = async ({ data: raw }) => {
        if (socket !== ws) return
        let frame
        try {
          frame = JSON.parse(raw)
        } catch {
          fail(new Error('Invalid chat WebSocket response.'), false)
          return
        }
        const { type, data } = frame
        if (
          type === 'error' ||
          (type === 'response' && data?.success === false)
        ) {
          const code = data?.code
          fail(
            Object.assign(
              new Error(data?.message || 'Chat subscription failed.'),
              { code },
            ),
            // Appwrite sends 401 before closing an expired JWT connection.
            // Only renew an established stream. A rejected login must stop.
            (phase === 'ready' && !!getJWT && code === 401) ||
              code === 429 ||
              (code >= 500 && code < 600),
          )
          return
        }
        if (type === 'connected' && phase === 'connected') {
          if (!getJWT) {
            if (data?.user?.$id) listen()
            else fail(new Error('Sign in before subscribing to chats.'), false)
            return
          }
          phase = 'authentication'
          try {
            const jwt = await userJWT()
            if (socket === ws) send('authentication', { jwt })
          } catch (error) {
            if (socket === ws) fail(error, false)
          }
          return
        }
        if (type === 'response' && data?.success && data.to === phase) {
          if (phase === 'authentication') listen()
          else if (phase === 'subscribe') {
            phase = 'ready'
            attempts = 0
            clearTimeout(watchdog)
            heartbeat = setInterval(() => {
              if (ws.readyState !== 1) return timeout()
              watchdog = setTimeout(timeout, 10000)
              send('ping', {})
            }, 25000)
            const reconnected = readyBefore
            readyBefore = true
            onReady?.({ reconnected })
          }
          return
        }
        if (phase !== 'ready') return
        if (type === 'pong') clearTimeout(watchdog)
        if (
          type === 'event' &&
          data?.channels?.includes(channel) &&
          data.events?.length &&
          data.payload?.roomId &&
          (roomId === undefined || roomId === data.payload.roomId)
        ) {
          onEvent({
            ...data.payload,
            type: data.events[0],
            timestamp: data.timestamp,
          })
        }
      }
    }
    connect()
    return stop
  }

  const messages = (roomId) => '/' + id(roomId) + '/messages'
  return {
    subscribe,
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
