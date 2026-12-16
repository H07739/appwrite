import { createHmac, timingSafeEqual } from 'node:crypto'
import { CATALOG, SEARCH, SearchError, WEBSITE } from './search.mjs'

const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const refLifetime = 15 * 60_000

function signature(value, key) {
  return createHmac('sha256', key).update('fly4all-hotel-details:' + value).digest()
}

export function makeDetailsRef(searchId, hotelId, key, now = Date.now()) {
  if (!idPattern.test(searchId) || !idPattern.test(hotelId)) return null
  const encoded = Buffer.from(JSON.stringify({ searchId, hotelId, expires: now + refLifetime })).toString('base64url')
  return encoded + '.' + signature(encoded, key).toString('base64url')
}

export function readDetailsRef(reference, key, now = Date.now()) {
  if (typeof reference !== 'string' || !/^[A-Za-z0-9_-]{1,432}\.[A-Za-z0-9_-]{43}$/.test(reference)) {
    throw new SearchError('invalid_hotel_reference', 400)
  }
  const [encoded, digest] = reference.split('.')
  const supplied = Buffer.from(digest, 'base64url')
  if (supplied.length !== 32 || !timingSafeEqual(supplied, signature(encoded, key))) {
    throw new SearchError('invalid_hotel_reference', 400)
  }

  let selection
  try {
    selection = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'))
  } catch {
    throw new SearchError('invalid_hotel_reference', 400)
  }
  if (typeof selection?.searchId !== 'string' || !idPattern.test(selection.searchId) ||
      typeof selection.hotelId !== 'string' || !idPattern.test(selection.hotelId) ||
      !Number.isSafeInteger(selection.expires)) {
    throw new SearchError('invalid_hotel_reference', 400)
  }
  if (selection.expires <= now) throw new SearchError('hotel_reference_expired', 410)
  return selection
}

function text(value, limit = 250) {
  return typeof value === 'string'
    ? value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit)
    : ''
}

function labels(value) {
  return Array.isArray(value)
    ? [...new Set(value.slice(0, 75).map(item => text(item?.name ?? item?.title ?? item)).filter(Boolean))]
    : []
}

function photos(payload) {
  const sources = [...(Array.isArray(payload.images) ? payload.images : []),
    ...(Array.isArray(payload.photos) ? payload.photos : [])]
  const urls = sources.slice(0, 100).flatMap(item => {
    const candidate = item?.url ?? item
    if (typeof candidate !== 'string' || candidate.length > 1000) return []
    try {
      const url = new URL(candidate)
      return url.protocol === 'https:' && !url.username && !url.password ? [url.href] : []
    } catch {
      return []
    }
  })
  return [...new Set(urls)].slice(0, 18)
}

function normalizeRoom(room, currency) {
  const price = room?.pricing?.totalFare
  const nightlyPrice = room?.pricing?.nightlyFare
  const priceCurrency = room?.pricing?.currency?.code ?? currency
  const name = text(room?.roomTypeName)
  if (!name || typeof room.available !== 'boolean' || !Number.isFinite(price) || price < 0 ||
      !Number.isFinite(nightlyPrice) || nightlyPrice < 0 || !/^[A-Z]{3}$/.test(priceCurrency ?? '')) {
    return null
  }
  const board = text(room.boardType)
  const cancellation = text(room.cancellationPolicy, 1000)
  return {
    name,
    available: room.available,
    price,
    nightlyPrice,
    currency: priceCurrency,
    ...(board && { board }),
    ...(typeof room.isRefundable === 'boolean' && { refundable: room.isRefundable }),
    ...(cancellation && { cancellation }),
  }
}

export function normalizeDetails(payload, hotelId) {
  const name = text(payload?.hotelName)
  if (!payload || typeof payload.hotelId !== 'string' || payload.hotelId.toLowerCase() !== hotelId.toLowerCase() || !name ||
      !Array.isArray(payload.rooms)) {
    throw new SearchError('fly4all_details_invalid', 502)
  }

  const rooms = payload.rooms.slice(0, 100).map(room => normalizeRoom(room, payload.currency?.code)).filter(Boolean)
  if (payload.rooms.length && !rooms.length) throw new SearchError('fly4all_details_invalid', 502)
  const hotel = {
    id: hotelId,
    name,
    source: 'fly4all',
    photos: photos(payload),
    amenities: labels(payload.hotelFacilities),
    roomCount: rooms.length,
  }
  for (const [key, raw] of Object.entries({
    address: payload.address,
    city: payload.city,
    country: payload.country,
    description: payload.description,
    checkInTime: payload.providerData?.checkInTime,
    checkOutTime: payload.providerData?.checkOutTime,
  })) {
    const value = text(raw, key === 'description' ? 1600 : 250)
    if (value) hotel[key] = value
  }
  if (Number.isFinite(payload.starRating) && payload.starRating > 0 && payload.starRating <= 5) {
    hotel.starRating = payload.starRating
  }

  return { data: [hotel], rooms: rooms.map(room => ({ ...room, hotelId, source: 'fly4all' })) }
}

export async function getHotelDetails(browser, { searchId, hotelId }) {
  const context = await browser.newContext({ locale: 'en-US', serviceWorkers: 'block' })
  const timer = setTimeout(() => { void context.close().catch(() => {}) }, 12_000)
  try {
    await context.route('**/*', route => {
      const request = route.request()
      const url = new URL(request.url())
      return [WEBSITE, CATALOG].includes(url.origin) && !['image', 'media', 'font'].includes(request.resourceType())
        ? route.continue()
        : route.abort()
    })
    const page = await context.newPage()
    const path = SEARCH + '/' + encodeURIComponent(searchId) + '/hotels/' + encodeURIComponent(hotelId)
    const details = page.waitForResponse(response => {
      const url = new URL(response.url())
      return url.origin === CATALOG && url.pathname === path && response.request().method() === 'GET'
    }, { timeout: 10_500 })
    void details.catch(() => {})

    const url = new URL('/hotel', WEBSITE)
    url.search = new URLSearchParams({ searchId, hotelId }).toString()
    await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 8500 })
    const response = await details
    if (response.status() === 404 || response.status() === 410) {
      throw new SearchError('hotel_reference_expired', 410)
    }
    if (!response.ok()) throw new SearchError('fly4all_details_unavailable', 502)
    const output = await response.json()
    if (output.success !== true) throw new SearchError('fly4all_details_invalid', 502)
    return normalizeDetails(output.payload, hotelId)
  } finally {
    clearTimeout(timer)
    await context.close().catch(() => {})
  }
}
