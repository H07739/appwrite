const { randomUUID } = require('node:crypto')

const cabins = new Set(['economy', 'premium_economy', 'business', 'first'])
const airportCode = /^[A-Z]{3}$/

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0, 10) === value
}

function createOfferRequest(input, today = new Date().toISOString().slice(0, 10)) {
  const { tripType, cabin, adults, children = 0, infants = 0, segments, returnDate } = input ?? {}
  if (!cabins.has(cabin)) throw new Error('Choose a supported cabin.')
  if (![adults, children, infants].every(Number.isInteger) || adults < 1 || children < 0
    || infants < 0 || infants > adults || adults + children > 9) {
    throw new Error('Use 1–9 passengers with seats and at most one lap infant per adult.')
  }

  if (!Array.isArray(segments) || segments.length > 6) throw new Error('Use up to six segments.')
  if (tripType === 'multi_city' ? segments.length < 2 : segments.length !== 1) {
    throw new Error('Use one outbound segment for one-way and return, or two to six for multi-city.')
  }

  const slices = segments.map(({ origin, destination, date } = {}, index) => {
    const from = typeof origin === 'string' ? origin.trim().toUpperCase() : ''
    const to = typeof destination === 'string' ? destination.trim().toUpperCase() : ''
    if (!airportCode.test(from) || !airportCode.test(to) || from === to) {
      throw new Error('Each segment needs two different three-letter IATA airport codes.')
    }
    if (!validDate(date) || date < today || (index > 0 && date < segments[index - 1].date)) {
      throw new Error('Use valid departure dates in chronological order, starting today or later.')
    }
    return { origin: from, destination: to, departure_date: date }
  })

  switch (tripType) {
    case 'round_trip': {
      const outbound = slices[0]
      if (!validDate(returnDate) || returnDate < outbound.departure_date) {
        throw new Error('The return date must be on or after the departure date.')
      }
      slices.push({ origin: outbound.destination, destination: outbound.origin, departure_date: returnDate })
      break
    }
    case 'one_way':
    case 'multi_city':
      if (returnDate !== undefined) throw new Error('Set the return date only for a round trip.')
      break
    default:
      throw new Error('Choose a supported trip type.')
  }

  return {
    slices,
    cabin_class: cabin,
    passengers: [
      ...Array.from({ length: adults }, () => ({ type: 'adult' })),
      ...Array.from({ length: children }, () => ({ type: 'child' })),
      ...Array.from({ length: infants }, () => ({ type: 'infant_without_seat' })),
    ],
  }
}

function normalizeOffer(offer, cabin, source) {
  return {
    offerId: offer.id,
    source,
    airline: offer.owner.name,
    cabin,
    amount: offer.total_amount,
    currency: offer.total_currency,
    segments: offer.slices.flatMap(({ segments }) => segments.map((segment) => ({
      origin: segment.origin.iata_code,
      destination: segment.destination.iata_code,
      departingAt: segment.departing_at,
      arrivingAt: segment.arriving_at,
      carrier: segment.marketing_carrier.iata_code,
      flightNumber: segment.marketing_carrier_flight_number,
    }))),
  }
}

module.exports = async ({ req, res, error }) => {
  const { input, environment } = req.bodyJson ?? {}
  let request
  try {
    request = createOfferRequest(input)
  } catch (invalid) {
    return res.json({ error: invalid.message }, 400)
  }

  const token = process.env.DUFFEL_ACCESS_TOKEN?.trim()
  if (!token) {
    if (environment !== 'test' || process.env.FLIGHT_SEARCH_DEMO !== 'true') {
      return res.json({ error: 'Flight provider credentials are missing.' }, 503)
    }
    return res.json({ data: [{
      offerId: 'demo-' + randomUUID(),
      source: 'demo',
      airline: 'عرض تجريبي',
      cabin: request.cabin_class,
      amount: '123.45',
      currency: 'USD',
      segments: request.slices.map(({ origin, destination, departure_date }, index) => ({
        origin, destination,
        departingAt: departure_date + 'T09:00:00',
        arrivingAt: departure_date + 'T12:00:00',
        carrier: 'DEMO',
        flightNumber: String(index + 1),
      })),
    }] })
  }

  try {
    const response = await fetch('https://api.duffel.com/air/offer_requests?return_offers=true&supplier_timeout=8000', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Duffel-Version': 'v2',
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ data: request }),
      signal: AbortSignal.timeout(11000),
      redirect: 'error',
    })
    if (!response.ok) throw new Error('Duffel request failed')
    const { data } = await response.json()
    if (!Array.isArray(data?.offers) || typeof data.live_mode !== 'boolean') {
      throw new Error('Unexpected Duffel response')
    }
    if (environment === 'production' && !data.live_mode) {
      throw new Error('Production flight searches require a live Duffel token')
    }
    const source = data.live_mode ? 'duffel-live' : 'duffel-test'
    return res.json({ data: data.offers.slice(0, 20).map((offer) => normalizeOffer(offer, request.cabin_class, source)) })
  } catch {
    error('Flight offer search failed')
    return res.json({ error: 'Flight offer search failed.' }, 502)
  }
}

module.exports.createOfferRequest = createOfferRequest
