import { expect, test } from 'bun:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./check-public.mjs', import.meta.url))

async function check({ api = true, consoleOK = true, realtime = true } = {}) {
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request, server) {
      const url = new URL(request.url)
      switch (url.pathname) {
        case '/v1/health/version':
          return api ? Response.json({ version: '2.8.0' }) : new Response('Gateway error', { status: 502 })
        case '/health':
          return new Response(consoleOK ? 'OK' : '<html>Wrong route</html>')
        case '/v1/realtime':
          if (
            url.searchParams.get('project') === 'console' &&
            url.searchParams.get('channels[]') === 'account' &&
            server.upgrade(request)
          ) return
      }
      return new Response(null, { status: 404 })
    },
    websocket: {
      open(socket) {
        socket.send(JSON.stringify({ type: realtime ? 'connected' : 'error', data: { private: 'do-not-log' } }))
      },
      message() {},
    },
  })

  try {
    const result = Bun.spawn([process.execPath, script, server.url.origin], { stdout: 'pipe' })
    const stdout = await new Response(result.stdout).text()
    expect(stdout).not.toContain('do-not-log')
    const { api: backend, console: ui, realtime: socket } = JSON.parse(stdout)
    expect([backend.ok, ui.ok, socket.ok]).toEqual([api, consoleOK, realtime])
    expect(await result.exited).toBe(api && consoleOK && realtime ? 0 : 1)
  } finally {
    server.stop(true)
  }
}

test('checks API, Console and the first Realtime frame independently', async () => {
  await check()
  await check({ realtime: false })
  await check({ api: false })
  await check({ consoleOK: false })
})
