const assert = require('node:assert/strict')
const test = require('node:test')
const handler = require('./index')
const { createOfferRequest } = handler

const today = '2026-12-18'
const outbound = { origin: 'bgw', destination: 'ist', date: '2027-01-10' }
const request = {
  tripType: 'one_way',
  cabin: 'premium_economy',
  adults: 2,
  children: 1,
  infants: 1,
  segments: [outbound],
}

test('maps selected cabin and passenger counts', () => {
  const result = createOfferRequest(request, today)
  assert.equal(result.cabin_class, 'premium_economy')
  assert.deepEqual(result.slices, [{ origin: 'BGW', destination: 'IST', departure_date: outbound.date }])
  assert.deepEqual(result.passengers.map(({ type }) => type), ['adult', 'adult', 'child', 'infant_without_seat'])
})

test('reverses round trip and preserves independent multi-city segments', () => {
  const round = createOfferRequest({ ...request, tripType: 'round_trip', returnDate: '2027-01-14' }, today)
  assert.deepEqual(round.slices[1], { origin: 'IST', destination: 'BGW', departure_date: '2027-01-14' })
  const multi = createOfferRequest({ ...request, tripType: 'multi_city', segments: [outbound, {
    origin: 'SAW', destination: 'CDG', date: '2027-01-12',
  }] }, today)
  assert.deepEqual(multi.slices[1], { origin: 'SAW', destination: 'CDG', departure_date: '2027-01-12' })
})

test('rejects invalid routes and passenger combinations', () => {
  assert.throws(() => createOfferRequest({ ...request, infants: 3 }, today), /lap infant/)
  assert.throws(() => createOfferRequest({ ...request, tripType: 'round_trip', returnDate: '2027-01-01' }, today), /return date/)
  assert.throws(() => createOfferRequest({ ...request, tripType: 'multi_city' }, today), /two to six/)
  assert.throws(() => createOfferRequest({ ...request, segments: [{ ...outbound, destination: 'BGW' }] }, today), /different/)
  assert.throws(() => createOfferRequest({ ...request, segments: [{ ...outbound, origin: 'ſAW' }] }, today), /IATA/)
  assert.throws(() => createOfferRequest({ ...request, segments: [null] }, today), /different/)
})

test('labels demo data and requires credentials outside Test', async (t) => {
  const demo = process.env.FLIGHT_SEARCH_DEMO
  const token = process.env.DUFFEL_ACCESS_TOKEN
  process.env.FLIGHT_SEARCH_DEMO = 'true'
  delete process.env.DUFFEL_ACCESS_TOKEN
  t.after(() => {
    if (demo === undefined) delete process.env.FLIGHT_SEARCH_DEMO
    else process.env.FLIGHT_SEARCH_DEMO = demo
    if (token === undefined) delete process.env.DUFFEL_ACCESS_TOKEN
    else process.env.DUFFEL_ACCESS_TOKEN = token
  })
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  const run = (environment) => handler({
    req: { bodyJson: { environment, input: { ...request, segments: [{ ...outbound, date }] } } },
    res: { json: (body, status = 200) => ({ body, status }) },
  })
  assert.equal((await run('test')).body.data[0].source, 'demo')
  assert.equal((await run('production')).status, 503)
})

test('retains valid supplier offers when other offers are incomplete', async (t) => {
  const token = process.env.DUFFEL_ACCESS_TOKEN
  process.env.DUFFEL_ACCESS_TOKEN = 'fake-test-token'
  t.after(() => {
    if (token === undefined) delete process.env.DUFFEL_ACCESS_TOKEN
    else process.env.DUFFEL_ACCESS_TOKEN = token
  })
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  const segment = {
    origin: { iata_code: 'BGW' }, destination: { iata_code: 'IST' },
    departing_at: date + 'T09:00:00', arriving_at: date + 'T12:00:00',
    marketing_carrier: { iata_code: 'TK' }, marketing_carrier_flight_number: '303',
  }
  const offer = {
    id: 'off_test', owner: { name: 'Example Airline' }, total_amount: '140.00',
    total_currency: 'USD', slices: [{ segments: [segment] }],
  }
  const partial = { ...offer, slices: [{ segments: [{ ...segment, marketing_carrier: null }] }] }
  let offers = [...Array(20).fill(partial), offer]
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({ data: { live_mode: true, offers } }),
  }))
  const run = () => handler({
    req: { bodyJson: { environment: 'production', input: { ...request, segments: [{ ...outbound, date }] } } },
    res: { json: (body, status = 200) => ({ body, status }) },
    error: () => {},
  })

  const result = await run()
  assert.equal(result.status, 200)
  assert.deepEqual(result.body.data.map(({ offerId }) => offerId), ['off_test'])
  offers = [partial]
  assert.equal((await run()).status, 502)
  offers = []
  assert.deepEqual((await run()).body.data, [])
})
