import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createWahaTransport } from './waha.mjs'

test('WAHA pairing, cutover, and duplicate prevention', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'appwrite-waha-'))
  await mkdir(join(directory, 'sends'))
  let state = 'SCAN_QR_CODE'
  let sendError = false
  let sent = 0
  let restartedSessions = 0
  const upstream = createServer(async (request, response) => {
    assert.equal(request.headers['x-api-key'], 'synthetic-key')
    response.setHeader('Content-Type', 'application/json')
    if (request.url === '/api/sessions/default') {
      response.end(JSON.stringify({ status: state }))
    } else if (request.url === '/api/sessions/default/restart') {
      assert.equal(request.method, 'POST')
      restartedSessions++
      response.end('{}')
    } else if (request.url === '/api/default/auth/qr?format=image') {
      response.end(JSON.stringify({ mimetype: 'image/png', data: 'cXJjb2Rl' }))
    } else if (request.url === '/api/sendText') {
      assert.equal(request.method, 'POST')
      const chunks = []
      for await (const chunk of request) chunks.push(chunk)
      assert.deepEqual(JSON.parse(Buffer.concat(chunks).toString()), {
        session: 'default',
        chatId: '12025550123@c.us',
        text: 'code 112233',
      })
      sent++
      response.statusCode = sendError ? 500 : 200
      response.end(JSON.stringify(sendError ? {} : { key: { fromMe: true, id: 'message-id' } }))
    } else {
      response.statusCode = 404
      response.end('{}')
    }
  })
  await new Promise(resolve => upstream.listen(0, '127.0.0.1', resolve))

  try {
    const config = { url: 'http://127.0.0.1:' + upstream.address().port, apiKey: 'synthetic-key', sessionDir: directory }
    const transport = createWahaTransport(config)
    const first = { id: '1'.repeat(64), to: '+12025550123', text: 'code 112233' }
    const second = { ...first, id: '2'.repeat(64) }

    assert.equal(await transport.sendIfReady(first), null)
    assert.deepEqual(await transport.pairing(), { status: 'qr', qr: 'cXJjb2Rl', engine: 'waha' })
    state = 'FAILED'
    assert.deepEqual(await transport.pairing(), { status: 'waiting', engine: 'waha' })
    await transport.pairing()
    assert.equal(restartedSessions, 1)
    state = 'WORKING'
    assert.deepEqual(await transport.pairing(), { status: 'linked', engine: 'waha' })
    assert.deepEqual(await transport.sendIfReady(first), { status: 200 })
    assert.deepEqual(await transport.sendIfReady(first), { status: 200 })
    assert.equal(sent, 1)

    sendError = true
    assert.equal((await transport.sendIfReady(second)).status, 409)
    assert.equal((await transport.sendIfReady(second)).status, 409)
    assert.equal(sent, 2)

    state = 'SCAN_QR_CODE'
    const restarted = createWahaTransport(config)
    assert.equal((await restarted.sendIfReady({ ...first, id: '3'.repeat(64) })).status, 503)
    assert.equal(sent, 2)
  } finally {
    await new Promise(resolve => upstream.close(resolve))
    await rm(directory, { recursive: true })
  }
})
