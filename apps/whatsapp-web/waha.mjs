import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const session = 'default'
const sessionPath = '/api/sessions/' + session
const uncertain = { status: 409, message: 'WhatsApp send could not be confirmed. Check the chat before retrying.' }
const notReady = { status: 503, message: 'Link the WAHA session first.' }

function missing(error) {
  if (error.code !== 'ENOENT') throw error
  return null
}

export function createWahaTransport({ url, apiKey, sessionDir }) {
  const activeFile = join(sessionDir, 'waha-active')
  let active = false
  let lastPairingRestart = 0

  async function request(path, body, timeout = body ? 12_000 : 4_000) {
    const response = await fetch(new URL(path, url), {
      method: body ? 'POST' : 'GET',
      headers: {
        'X-Api-Key': apiKey,
        'Accept': 'application/json',
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
      redirect: 'error',
    })
    if (!response.ok) throw new Error('WAHA request failed: ' + response.status)
    return response.json()
  }

  async function isActivated() {
    if (!active) active = await readFile(activeFile, 'utf8').catch(missing) === 'active'
    return active
  }

  async function status() {
    const result = await request(sessionPath)
    if (result.status === 'WORKING' && !await isActivated()) {
      await writeFile(activeFile, 'active', { mode: 0o600 })
      active = true
    }
    return result.status
  }

  return {
    isActivated,
    async pairing() {
      const state = await status()
      if (state === 'WORKING') return { status: 'linked', engine: 'waha' }
      // NOWEB can stop offering QR codes after the linking window expires.
      // Only a pairing request restarts that session, never an OTP send.
      if (['FAILED', 'STOPPED'].includes(state) && Date.now() - lastPairingRestart >= 30_000) {
        lastPairingRestart = Date.now()
        const action = state === 'FAILED' ? '/restart' : '/start'
        await request(sessionPath + action, {}, 5_000).catch(() => {})
        return { status: 'waiting', engine: 'waha' }
      }
      if (state !== 'SCAN_QR_CODE') return { status: 'waiting', engine: 'waha' }

      const qr = await request('/api/' + session + '/auth/qr?format=image')
      if (qr.mimetype !== 'image/png' || typeof qr.data !== 'string'
        || qr.data.length > 500_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(qr.data)) {
        throw new Error('WAHA did not return a valid QR image.')
      }
      return { status: 'qr', qr: qr.data, engine: 'waha' }
    },
    async sendIfReady({ id, to, text }) {
      const record = join(sessionDir, 'sends', id)
      const previous = await readFile(record, 'utf8').catch(missing)
      if (previous === 'sent') return { status: 200 }
      if (previous === 'pending') return uncertain

      let state
      try {
        state = await status()
      } catch {
        if (await isActivated()) return notReady
        return null
      }
      if (state !== 'WORKING') return await isActivated() ? notReady : null

      // Write the same ledger as the browser path. A timeout after submission
      // is ambiguous, so the same request ID must never send again.
      try {
        await writeFile(record, 'pending', { flag: 'wx', mode: 0o600 })
      } catch (error) {
        if (error.code === 'EEXIST') {
          return await readFile(record, 'utf8') === 'sent' ? { status: 200 } : uncertain
        }
        throw error
      }
      try {
        const result = await request('/api/sendText', {
          session,
          chatId: to.slice(1) + '@c.us',
          text,
        })
        // NOWEB returns the Baileys message object with its ID under key.
        const id = result.id ?? (result.key?.fromMe === true ? result.key.id : null)
        if (typeof id !== 'string' || !id) return uncertain

        await writeFile(record + '.sent', 'sent', { mode: 0o600 })
        await rename(record + '.sent', record)
        return { status: 200 }
      } catch {
        console.warn(JSON.stringify({ event: 'whatsapp-waha-send', status: 'unconfirmed' }))
        return uncertain
      }
    },
  }
}
