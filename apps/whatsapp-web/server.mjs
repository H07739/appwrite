import { randomUUID, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { chromium } from 'playwright'
import { createWahaTransport } from './waha.mjs'

const sendToken = process.env.WHATSAPP_SEND_TOKEN ?? ''
if (!/^[a-f0-9]{64}$/.test(sendToken)) {
  throw new Error('Configure a 64-character hexadecimal send token')
}

await mkdir('/session/sends', { mode: 0o700, recursive: true })

const origin = 'https://web.whatsapp.com'
const qrSelector = '[data-ref] canvas'
const messageSelector = '#main [data-id]'
const uncertain = { status: 409, message: 'WhatsApp send could not be confirmed. Check the chat before retrying.' }
const notReady = { status: 503, message: 'Link the WhatsApp Web session first.' }
const waha = process.env.WHATSAPP_WAHA_URL
  ? createWahaTransport({ url: process.env.WHATSAPP_WAHA_URL, apiKey: sendToken, sessionDir: '/session' })
  : null
let browser
let browserStart

async function openBrowser() {
  const context = await chromium.launchPersistentContext('/session', {
    headless: false,
    locale: 'en-US',
    acceptDownloads: false,
  })
  browser = context
  context.on('close', () => {
    if (browser === context) {
      browser = undefined
      browserStart = undefined
    }
  })
  const page = context.pages()[0]
  await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => {})
  return page
}

async function stopBrowser() {
  if (!browserStart) return
  const starting = browserStart
  await starting.catch(() => {})
  const context = browser
  browser = undefined
  browserStart = undefined
  await context?.close()
}

function browserPage() {
  browserStart ??= openBrowser().catch(error => {
    browserStart = undefined
    throw error
  })
  return browserStart
}

function matches(actual, expected) {
  const supplied = Buffer.from(actual ?? '')
  const required = Buffer.from(expected)
  return supplied.length === required.length && timingSafeEqual(supplied, required)
}

function reply(response, status, body) {
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(JSON.stringify(body))
}

async function readMessage(request) {
  let body = ''
  request.setEncoding('utf8')
  for await (const chunk of request) {
    body += chunk
    if (Buffer.byteLength(body) > 32_768) return null
  }
  const message = JSON.parse(body)
  if (typeof message?.id !== 'string' || !/^[a-f0-9]{64}$/.test(message.id)) return null
  if (typeof message.to !== 'string' || !/^\+[1-9][0-9]{6,14}$/.test(message.to)) return null
  if (typeof message.text !== 'string' || !message.text.trim() || [...message.text].length > 4096) return null
  return message
}

let pending = 0
let queue = Promise.resolve()

async function sendAttempt(page, { id, to, text }) {
  const record = '/session/sends/' + id
  const previous = await readFile(record, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  if (previous === 'sent') return { status: 200 }
  if (previous === 'pending') return uncertain

  // Latch the linked-device state before navigating, so an unpaired request
  // cannot replace the code displayed on the pairing page.
  if (!await page.locator('#pane-side').isVisible()) {
    return notReady
  }

  const url = new URL('/send', origin)
  url.searchParams.set('phone', to.slice(1))
  const draftMarker = randomUUID()
  url.searchParams.set('text', draftMarker)
  let recorded = false
  let stage = 'navigation'
  try {
    await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 18_000 })
    // The click-to-chat route fills this unique draft only after the phone
    // number was accepted. Avoid sending to a chat restored by the browser.
    const composer = page.locator('#main footer [contenteditable="true"][role="textbox"]')
    stage = 'composer'
    await composer.filter({ hasText: draftMarker }).waitFor({ timeout: 15_000 })
    await composer.fill(text, { timeout: 4_000 })
    const normalize = value => value.replace(/\s+/g, ' ').trim()
    if (normalize(await composer.innerText({ timeout: 4_000 })) !== normalize(text)) {
      throw new Error('The WhatsApp composer did not contain the requested message.')
    }

    // Observe a new outgoing bubble. A click without this confirmation is
    // ambiguous and must never be retried by the bridge.
    const messages = page.locator(messageSelector)
    const previousIds = await messages.evaluateAll(rows => rows.map(row => row.dataset.id))
    const footer = page.locator('#main footer')
    const sendButton = footer.getByRole('button', { name: /^(Send|إرسال)$/ })
      .or(footer.locator('button').filter({
        has: page.locator('[data-icon="send"], [data-icon="wds-ic-send-filled"]'),
      }))
      .first()
    stage = 'send-control'
    await sendButton.click({ trial: true, timeout: 5000 })
    await writeFile(record, 'pending', { flag: 'wx', mode: 0o600 })
    recorded = true
    stage = 'confirmation'
    await sendButton.click({ timeout: 4000 })
    await page.waitForFunction(
      ({ selector, previousIds, expectedText }) => [...document.querySelectorAll(selector)]
        .some(row => row.dataset.id && !previousIds.includes(row.dataset.id)
          && row.innerText.replace(/\s+/g, ' ').trim().includes(expectedText)),
      { selector: messageSelector, previousIds, expectedText: normalize(text) },
      { timeout: 8000 },
    )
    await writeFile(record + '.sent', 'sent', { mode: 0o600 })
    await rename(record + '.sent', record)
    return { status: 200 }
  } catch {
    // A recorded attempt may already have sent a message. Never click again.
    console.warn(JSON.stringify({ event: 'whatsapp-send', stage, recorded }))
    return recorded ? uncertain : { status: 422, message: 'WhatsApp could not open this number or prepare the message.' }
  }
}

async function send(message) {
  if (waha) {
    const result = await waha.sendIfReady(message)
    if (await waha.isActivated()) {
      void stopBrowser().catch(() => {})
      return result ?? notReady
    }
    if (result) return result
  }
  const page = await browserPage()
  const result = await sendAttempt(page, message)
  if (result.status !== 422) return result

  // The first attempt stopped before clicking Send. Refresh the linked session
  // before retrying, rather than waiting on the old chat or its stale dialog.
  await page.goto(origin, { waitUntil: 'domcontentloaded', timeout: 12_000 }).catch(() => {})
  const linked = page.locator('#pane-side')
  if (!await linked.waitFor({ timeout: 12_000 }).then(() => true, () => false)) return notReady
  return sendAttempt(page, message)
}

async function pairingStatus() {
  if (waha) {
    const result = await waha.pairing()
    if (result.status === 'linked' && pending === 0) void stopBrowser().catch(() => {})
    return result
  }
  const page = await browserPage()
  if (await page.locator('#pane-side').isVisible()) return { status: 'linked' }
  const qr = page.locator(qrSelector).first()
  if (pending > 0 || !await qr.isVisible()) return { status: 'waiting' }
  const png = await qr.screenshot({ timeout: 3000 })
  return { status: 'qr', qr: png.toString('base64') }
}

const sendServer = createServer(async (request, response) => {
  if (!matches(request.headers.authorization, 'Bearer ' + sendToken)) return reply(response, 401, {})
  if (request.method === 'GET' && request.url === '/pairing') {
    try {
      return reply(response, 200, await pairingStatus())
    } catch {
      return reply(response, 503, {})
    }
  }
  if (request.method !== 'POST' || request.url !== '/send') return reply(response, 404, {})
  if (pending >= 3) return reply(response, 503, { message: 'WhatsApp Web is busy.' })

  pending++
  try {
    const message = await readMessage(request).catch(() => null)
    if (!message) return reply(response, 400, { message: 'Enter a valid international phone number and message.' })

    const job = queue.then(async () => {
      if (response.destroyed) return { status: 499 }
      return send(message)
    })
    queue = job.catch(() => {})
    const { status, message: error } = await job
    if (!response.destroyed) reply(response, status, error ? { message: error } : {})
  } catch {
    if (!response.destroyed) reply(response, 503, { message: 'WhatsApp Web is unavailable.' })
  } finally {
    pending--
  }
})
sendServer.requestTimeout = 10_000

sendServer.listen(9205, '0.0.0.0')

// Warm the existing linked browser during migration without opening a
// second WhatsApp client for new WAHA installations.
if ((!waha || !await waha.isActivated())
  && await stat('/session/Default/Local Storage').then(() => true, () => false)) {
  void browserPage().catch(() => {})
}
process.on('SIGTERM', async () => {
  sendServer.close()
  await stopBrowser()
})
