import { timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { chromium } from 'playwright'
import { SearchError, searchHotels, validateInput } from './search.mjs'
import { getHotelDetails, makeDetailsRef, readDetailsRef } from './details.mjs'

const token = process.env.FLY4ALL_BRIDGE_TOKEN ?? ''
if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('Configure a 64-character FLY4ALL_BRIDGE_TOKEN')

const expected = Buffer.from('Bearer ' + token)
const browser = await chromium.launch()
browser.on('disconnected', () => process.exit(1))
let active = 0

function send(response, status, payload) {
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  })
  response.end(JSON.stringify(payload))
}

async function readBody(request) {
  let body = ''
  request.setEncoding('utf8')
  for await (const chunk of request) {
    body += chunk
    if (Buffer.byteLength(body) > 2048) throw new SearchError('request_too_large', 413)
  }
  try {
    return JSON.parse(body)
  } catch {
    throw new SearchError('invalid_request_body', 400)
  }
}

createServer(async (request, response) => {
  if (request.method !== 'POST' || !['/search', '/details'].includes(request.url)) return send(response, 404, {})
  const supplied = Buffer.from(request.headers.authorization ?? '')
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return send(response, 401, { type: 'unauthorized' })
  }
  if (active >= 2) return send(response, 503, { type: 'fly4all_bridge_busy' })

  active++
  try {
    const input = await readBody(request)
    if (request.url === '/details') {
      const selection = readDetailsRef(input?.detailsRef, token)
      send(response, 200, await getHotelDetails(browser, selection))
      return
    }

    const { data, complete, searchId } = await searchHotels(browser, validateInput(input))
    send(response, 200, {
      complete,
      data: data.map(hotel => {
        const detailsRef = makeDetailsRef(searchId, hotel.id, token)
        return detailsRef ? { ...hotel, detailsRef } : hotel
      }),
    })
  } catch (error) {
    if (error instanceof SearchError) send(response, error.status, { type: error.type })
    else send(response, 504, { type: request.url === '/details' ? 'fly4all_details_timeout' : 'fly4all_search_timeout' })
  } finally {
    active--
  }
}).listen(9206, '0.0.0.0')
