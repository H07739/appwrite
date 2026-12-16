const { load } = require('cheerio/slim')

const sites = {
  intrepid: 'https://www.intrepidtravel.com',
  'g-adventures': 'https://www.gadventures.com',
  exodus: 'https://www.exodustravels.com',
}

const destinations = {
  morocco: ['المغرب', 'north-africa-middle-east', 'africa'],
  egypt: ['مصر', 'north-africa-middle-east', 'africa'],
  jordan: ['الأردن', 'north-africa-middle-east', 'middle-east'],
  turkey: ['تركيا', 'europe', 'europe'],
  italy: ['إيطاليا', 'europe', 'europe'],
  japan: ['اليابان', 'asia', 'asia'],
  thailand: ['تايلاند', 'asia', 'asia'],
}
const patterns = {
  intrepid: /^\/us\/([a-z-]+)\/[a-z0-9-]+-\d+$/,
  'g-adventures': /^\/trips\/[a-z0-9-]+\/[A-Z][A-Z0-9]+\/$/,
  exodus: /^\/us\/trips\/([a-z-]+)-holidays\/[a-z-]+\/[a-z0-9-]+\/[a-z0-9]+$/,
}
const maxPageBytes = 4 * 1024 * 1024
const cache = new Map()
let nextGRequest = 0

class TourError extends Error {
  constructor(code, status = 502) {
    super(code)
    this.status = status
  }
}

function clean(value, limit = 255) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, limit) : ''
}

function destinationKey(value) {
  const term = clean(value).toLowerCase().replace(/[أإآ]/g, 'ا')
  return Object.keys(destinations).find(key =>
    key === term || destinations[key][0].replace(/[أإآ]/g, 'ا') === term
  )
}

function readSettings(value) {
  if (value === undefined || value === null) return {}
  if (typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !['operation', 'destinations', 'defaultDestination', 'maxResults'].includes(key))) {
    throw new TourError('invalid_tour_provider_settings', 422)
  }

  const { operation, destinations: allowed, defaultDestination, maxResults } = value
  if ((operation !== undefined && operation !== 'search' && operation !== 'details') ||
      (maxResults !== undefined && (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 15)) ||
      (allowed !== undefined && (!Array.isArray(allowed) || !allowed.length ||
        allowed.length > Object.keys(destinations).length || allowed.some(item => !destinationKey(item))))) {
    throw new TourError('invalid_tour_provider_settings', 422)
  }
  const destinationList = allowed?.map(destinationKey)
  const fallback = destinationKey(defaultDestination)
  if (defaultDestination !== undefined && (!fallback || (destinationList && !destinationList.includes(fallback)))) {
    throw new TourError('invalid_tour_provider_settings', 422)
  }
  return { operation, destinations: destinationList, defaultDestination: fallback, maxResults }
}

function tourPath(provider, href) {
  if (typeof href !== 'string' || href.length > 250) return null
  try {
    const url = new URL(href, sites[provider])
    if (url.origin === sites[provider] && !url.username && !url.password &&
        patterns[provider].test(url.pathname) &&
        !/(?:^|[-/])(?:private|self-guided|tailor-made|independent)(?:[-/]|$)/i.test(url.pathname)) {
      return url.pathname
    }
  } catch {
    return null
  }
  return null
}

async function fetchPage(provider, path) {
  const key = sites[provider] + path
  const existing = cache.get(key)
  if (existing && existing.expires > Date.now()) return existing.promise

  const promise = (async () => {
    // The G Adventures public crawler policy specifies one second between requests.
    if (provider === 'g-adventures') {
      const delay = Math.max(0, nextGRequest - Date.now())
      nextGRequest = Date.now() + delay + 1100
      await new Promise(resolve => setTimeout(resolve, delay))
    }
    const response = await fetch(key, {
      redirect: 'error',
      signal: AbortSignal.timeout(7500),
      headers: { Accept: 'text/html, application/xml' },
    })
    if (response.status === 404) throw new TourError('tour_not_found', 404)
    if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxPageBytes) {
      throw new TourError('tour_source_unavailable')
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let bytes = 0
    let html = ''
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > maxPageBytes) throw new TourError('tour_source_limit')
        html += decoder.decode(value, { stream: true })
      }
      return html + decoder.decode()
    } finally {
      await reader.cancel().catch(() => {})
    }
  })()
  if (cache.size >= 12) cache.delete(cache.keys().next().value)
  cache.set(key, { promise, expires: Date.now() + 5 * 60_000 })
  try {
    return await promise
  } catch (error) {
    if (cache.get(key)?.promise === promise) cache.delete(key)
    throw error
  }
}

function metadata($, html) {
  const entries = []
  const add = value => {
    if (Array.isArray(value)) value.forEach(add)
    else if (value && typeof value === 'object') {
      entries.push(value)
      if (Array.isArray(value['@graph'])) value['@graph'].forEach(add)
    }
  }
  for (const script of $('script[type="application/ld+json"]').toArray()) {
    try { add(JSON.parse($(script).text())) } catch { /* other page metadata */ }
  }
  if (!entries.length && html) {
    // React serializes JSON-LD as text in the public page. Decode strings without executing scripts.
    for (const [, encoded] of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
      try {
        for (const [, data] of JSON.parse(encoded).matchAll(/"__html":("(?:[^"\\]|\\.)*")/g)) {
          const value = JSON.parse(data)
          if (value.startsWith('{') || value.startsWith('[')) add(JSON.parse(value))
        }
      } catch { /* unrelated React payload */ }
    }
  }
  return entries
}

function dollars(text) {
  const value = clean(String(text ?? '')).replace(/[$,]/g, '')
  return /^\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : undefined
}

function priceFields(raw, currency) {
  const price = dollars(raw)
  return price !== undefined && price > 0 && clean(currency).toUpperCase() === 'USD'
    ? { priceFrom: price, currency: 'USD' }
    : {}
}

function titleFromPath(path) {
  const parts = path.split('/').filter(Boolean)
  const slug = parts.at(-1).match(/-\d+$/) ? parts.at(-1).replace(/-\d+$/, '') : parts.at(-2)
  return slug.replaceAll('-', ' ').replace(/\b[a-z]/g, char => char.toUpperCase())
}

function result(provider, path, name, destination, fields = {}) {
  return {
    id: provider + ':' + path.split('/').filter(Boolean).at(-1),
    providerId: provider,
    reference: path,
    name: clean(name) || titleFromPath(path),
    ...(destination && { destination }),
    url: sites[provider] + path,
    ...fields,
  }
}

function collectListing(provider, destination, html) {
  const $ = load(html)
  const items = new Map()
  const add = (href, name, fields) => {
    const path = tourPath(provider, href)
    if (!path || (provider !== 'g-adventures' && patterns[provider].exec(path)[1] !== destination) || items.has(path)) return
    items.set(path, result(provider, path, name, destination, fields))
  }
  if (provider === 'intrepid') {
    $('a[data-cy="card"]').each((_, node) => {
      const card = $(node)
      const days = Number(card.find('[data-cy="product-card__details"]').text().match(/(\d+)\s+days?\b/i)?.[1])
      const price = card.find('[data-cy="price-value"]').last().text()
      const currency = card.find('[data-cy="price-currency-code"]').last().text()
      add(card.attr('href'), card.find('[data-cy="product-card-header-title"]').text(), {
        ...(days > 0 && { durationDays: days }),
        ...priceFields(price, currency),
      })
    })
  } else {
    const collection = metadata($).find(entry => entry['@type'] === 'CollectionPage')
    for (const item of collection?.mainEntity?.itemListElement ?? []) {
      add(item.url, item.name)
    }
    $('a[href*="/trips/"]').each((_, node) => {
      add($(node).attr('href'), $(node).find('img').attr('alt'))
    })
  }
  return [...items.values()]
}

async function listTours(provider, input, settings = {}) {
  const destination = destinationKey(input.destination ?? settings.defaultDestination)
  if (destination && settings.destinations && !settings.destinations.includes(destination)) return []
  if (!destination) throw new TourError('unsupported_tour_destination', 422)
  const [, gRegion, exRegion] = destinations[destination]
  const path = {
    intrepid: '/us/' + destination,
    'g-adventures': '/destinations/' + gRegion + '/' + destination + '-tours/',
    exodus: '/us/destinations/' + exRegion + '-holidays/' + destination + '-holidays',
  }[provider]
  const html = await fetchPage(provider, path)
  let items
  if (provider === 'g-adventures') {
    const $ = load(html)
    const codes = new Set($('[data-sku]').toArray().flatMap(node => ($(node).attr('data-sku') ?? '').split(','))
      .map(code => code.trim()).filter(code => /^[A-Z][A-Z0-9]{2,9}$/.test(code)))
    if (!codes.size) throw new TourError('tour_catalog_unavailable')
    const sitemap = load(await fetchPage(provider, '/sitemap.xml'), { xml: true })
    const refs = new Set(sitemap('loc').toArray().map(node => tourPath(provider, sitemap(node).text()))
      .filter(path => path && codes.has(path.split('/').at(-2))))
    items = [...refs].map(path => result(provider, path, '', destination))
  } else {
    items = collectListing(provider, destination, html)
  }
  if (!items.length) throw new TourError('tour_catalog_unavailable')
  const keyword = clean(input.keyword, 80).toLowerCase()
  const requested = Number.isInteger(input.limit) ? Math.max(1, Math.min(input.limit, 15)) : 6
  return items.filter(item => !keyword || item.name.toLowerCase().includes(keyword))
    .slice(0, Math.min(requested, settings.maxResults ?? 15))
}

function normalizeDetails(provider, path, html) {
  const $ = load(html)
  const entries = metadata($, html)
  const product = entries.find(entry => entry['@type'] === 'Product')
  const tourist = entries.find(entry => entry['@type'] === 'TouristTrip')
  const heading = $('h1').first().text()
  const name = clean(product?.name || tourist?.name || heading)
  if (!name) throw new TourError('tour_details_unavailable')
  const itinerary = new Map()
  const day = (number, title) => {
    const label = clean(title).replace(/^Day\s+\d+\s*[•:\-]?\s*/i, '')
    if (Number.isInteger(number) && number > 0 && number <= 90 && label && !itinerary.has(number)) {
      itinerary.set(number, { day: number, title: label })
    }
  }
  if (provider === 'exodus') {
    for (const item of tourist?.itinerary?.itemListElement ?? []) {
      day(Number(item.position), item.item?.name)
    }
  } else if (provider === 'intrepid') {
    $('[data-cy="trip-itinerary-day"]').each((_, node) => {
      day(Number($(node).attr('data-day-number')), $(node).find('button').first().text())
    })
  } else {
    $('#itinerary [class*="itinerary_day_card_badge"]').each((_, node) => {
      const number = Number($(node).text().match(/day\s+(\d+)/i)?.[1])
      day(number, $(node).parent().find('[class*="itinerary_day_card_location"]').first().text())
    })
  }
  const offer = product?.offers
  const pricing = Array.isArray(offer) ? offer.find(item => item.priceCurrency?.toUpperCase() === 'USD') : offer
  const destination = provider === 'g-adventures'
    ? undefined
    : patterns[provider].exec(path)[1]
  const description = clean(product?.description || tourist?.description || $('meta[property="og:description"]').attr('content'), 450)
  const pageDuration = Number($('main').text().match(/\b(\d{1,2})\s+days?\b/i)?.[1])
  const duration = itinerary.size ? Math.max(...itinerary.keys()) : pageDuration
  if (!itinerary.size && !description) throw new TourError('tour_details_unavailable')
  return result(provider, path, name, destination, {
    ...(duration > 0 && { durationDays: duration }),
    ...(description && { description }),
    itinerary: [...itinerary.values()].sort((a, b) => a.day - b.day),
    ...priceFields(pricing?.price ?? pricing?.lowPrice, pricing?.priceCurrency),
  })
}

async function getDetails(provider, input, offerId) {
  const path = tourPath(provider, offerId)
  if (!path || path !== offerId || (input.reference && input.reference !== offerId)) {
    throw new TourError('invalid_tour_reference', 400)
  }
  const html = await fetchPage(provider, path)
  return normalizeDetails(provider, path, html)
}

module.exports = async ({ req, res, error }) => {
  const provider = process.env.GROUP_TOUR_PROVIDER
  if (!Object.hasOwn(sites, provider)) return res.json({ type: 'tour_provider_unconfigured' }, 502)
  try {
    const request = req.bodyJson ?? {}
    const input = request.input ?? {}
    const settings = readSettings(request.providerSettings)
    const defaultOperation = { 'group-tours': 'search', 'group-tour-details': 'details' }[request.endpointId]
    const operation = settings.operation ?? defaultOperation
    if (operation === 'search') return res.json({ data: await listTours(provider, input, settings) })
    if (operation === 'details') return res.json({ data: [await getDetails(provider, input, request.offerId)] })
    return res.json({ type: 'unknown_tour_operation' }, 400)
  } catch (cause) {
    const code = cause instanceof TourError ? cause.message : 'tour_source_unavailable'
    error(code)
    return res.json({ type: code }, cause instanceof TourError ? cause.status : 502)
  }
}

module.exports.listTours = listTours
module.exports.getDetails = getDetails
