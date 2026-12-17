const assert = require('node:assert/strict')
const { test } = require('node:test')
const provider = require('./index.js')

function execute(body) {
  return provider({
    req: { bodyJson: body },
    res: { json: (data, status = 200) => ({ data, status }) },
    error: () => {},
  })
}

test('preserves the city contract and applies an optional country filter', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.toString(), 'https://api.tourscope.site/common/v1/cities/search?query=Baghdad')
    assert.equal(options.redirect, 'error')
    return Response.json({
      success: true,
      payload: [
        { id: 'city-id', name: 'Baghdad', countryCode: 'IQ', countryName: 'Iraq' },
        { id: 'another-city', name: 'Another city', countryCode: 'US' },
      ],
    })
  })
  const result = await execute({ input: { city: ' Baghdad ', countryCode: 'iq' } })
  assert.deepEqual(result, {
    status: 200,
    data: { data: [{ id: 'city-id', name: 'Baghdad', countryCode: 'IQ', countryName: 'Iraq', source: 'fly4all' }] },
  })
  assert.equal(fetch.mock.callCount(), 1)
})

test('returns IATA airports and discards other upstream records and fields', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url.toString(), 'https://api.tourscope.site/common/v1/airports/search?query=BGW&withCities=false')
    return Response.json({ success: true, payload: [
      { iataCode: 'BGW', name: 'Baghdad Airport', municipality: 'Baghdad', countryCode: 'IQ', countryName: 'Iraq', latitude: '33' },
      { iataCode: 'invalid', name: 'Not an airport', countryCode: 'IQ' },
    ] })
  })
  const result = await execute({ input: { query: 'BGW' }, providerSettings: { lookup: 'airports' } })
  assert.deepEqual(result.data.data, [
    { id: 'BGW', iata: 'BGW', name: 'Baghdad Airport', city: 'Baghdad', countryCode: 'IQ', countryName: 'Iraq', source: 'fly4all' },
  ])
})

test('rejects invalid arguments before fetching and maps access denials to a provider error', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 403 }))
  assert.equal((await execute({ input: { city: 'X' } })).status, 400)
  assert.equal((await execute({ input: { city: 'Baghdad' }, providerSettings: { lookup: '/unsupported' } })).status, 500)
  assert.equal(fetch.mock.callCount(), 0)
  assert.deepEqual(await execute({ input: { city: 'Baghdad' } }), {
    status: 502, data: { type: 'fly4all_destination_unavailable' },
  })
  assert.equal(fetch.mock.callCount(), 1)
})
