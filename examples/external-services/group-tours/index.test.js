const assert = require('node:assert/strict')
const test = require('node:test')
const tours = require('./index.js')
const actualFetch = global.fetch

const listings = {
  'https://www.intrepidtravel.com/us/morocco': `
    <a data-cy="card" href="/us/morocco/desert-tour-123">
      <span data-cy="product-card-header-title">Desert group tour</span>
      <span data-cy="product-card__details">5 days</span>
      <span data-cy="price-currency-code">USD</span><span data-cy="price-value">$400</span>
      <span data-cy="price-currency-code">USD</span><span data-cy="price-value">$320</span>
    </a>
    <a data-cy="card" href="https://external.example/us/morocco/test-444">Other site</a>`,
  'https://www.intrepidtravel.com/us/morocco/desert-tour-123': `
    <h1>Desert group tour</h1>
    <section data-cy="trip-itinerary-day" data-day-number="1"><button>Day 1 • Meeting</button></section>`,
  'https://www.gadventures.com/destinations/north-africa-middle-east/morocco-tours/': '<div data-sku="ABCD,EFGH"></div>',
  'https://www.gadventures.com/sitemap.xml': `
    <urlset>
      <url><loc>https://www.gadventures.com/trips/morocco-desert/ABCD/</loc></url>
      <url><loc>https://www.gadventures.com/trips/private-trip/EFGH/</loc></url>
      <url><loc>https://www.gadventures.com/trips/other-country/IJKL/</loc></url>
    </urlset>`,
  'https://www.gadventures.com/trips/morocco-desert/ABCD/': `
    <h1>Morocco Desert</h1>
    <section id="itinerary"><div><span class="itinerary_day_card_badge">Day 1</span>
    <span class="itinerary_day_card_location">Morocco</span></div></section>`,
  'https://www.exodustravels.com/us/destinations/africa-holidays/morocco-holidays': `
    <script type="application/ld+json">{"@type":"CollectionPage","mainEntity":{"itemListElement":[
      {"url":"https://www.exodustravels.com/us/trips/morocco-holidays/culture/morocco-highlights/ab"}
    ]}}</script>`,
  'https://www.exodustravels.com/us/trips/morocco-holidays/culture/morocco-highlights/ab': `
    <script type="application/ld+json">{"@type":"Product","name":"Morocco Highlights",
        "offers":{"lowPrice":100,"priceCurrency":"USD"}}</script>
    <script type="application/ld+json">{"@type":"TouristTrip","itinerary":{"itemListElement":[
        {"position":1,"item":{"name":"Meet the group"}}
    ]}}</script>`,
}

test('three public catalog formats produce selectable trips and normalized itinerary items', async () => {
  global.fetch = async url => new Response(listings[url] ?? '', { status: listings[url] ? 200 : 404 })
  try {
    for (const providerId of ['intrepid', 'g-adventures', 'exodus']) {
      const rows = await tours.listTours(providerId, { destination: 'المغرب' })
      assert.equal(rows.length, 1)
      const row = rows[0]
      assert.equal(row.providerId, providerId)
      assert.equal(row.destination, 'morocco')
      if (providerId === 'intrepid') assert.equal(row.priceFrom, 320)
      const detail = await tours.getDetails(providerId, {}, row.reference)
      assert.equal(detail.reference, row.reference)
      assert.equal(detail.providerId, providerId)
      assert.equal(detail.itinerary[0]?.day, 1)
      assert.ok(detail.itinerary[0]?.title)
    }
  } finally {
    global.fetch = actualFetch
  }
})

test('rejects external or mismatched references before making a request', async () => {
  await assert.rejects(
    tours.getDetails('intrepid', {}, 'https://external.example/us/morocco/desert-tour-123'),
    /invalid_tour_reference/
  )
  await assert.rejects(
    tours.getDetails('intrepid', { reference: '/us/morocco/desert-tour-456' }, '/us/morocco/desert-tour-123'),
    /invalid_tour_reference/
  )
})

test('saved adapter settings select an operation and restrict its catalog', async (context) => {
  context.mock.method(global, 'fetch', async url => new Response(listings[url] ?? '', { status: listings[url] ? 200 : 404 }))
  const previous = process.env.GROUP_TOUR_PROVIDER
  process.env.GROUP_TOUR_PROVIDER = 'intrepid'
  try {
    const run = body => tours({
      req: { bodyJson: { endpointId: 'custom-user-endpoint', ...body } },
      error() {},
      res: { json: (value, status = 200) => ({ value, status }) },
    })
    const settings = { operation: 'search', destinations: ['المغرب'], defaultDestination: 'morocco', maxResults: 1 }
    const result = await run({ input: {}, providerSettings: settings })
    assert.equal(result.status, 200)
    assert.equal(result.value.data[0]?.destination, 'morocco')
    assert.equal(result.value.data.length, 1)
    assert.deepEqual(await run({ input: { destination: 'egypt' }, providerSettings: settings }), {
      status: 200, value: { data: [] },
    })
    assert.equal((await run({ providerSettings: { ...settings, defaultDestination: 'egypt' } })).status, 422)
    const detail = await run({ providerSettings: { operation: 'details' }, offerId: result.value.data[0].reference })
    assert.equal(detail.value.data[0]?.itinerary[0]?.title, 'Meeting')
  } finally {
    if (previous === undefined) delete process.env.GROUP_TOUR_PROVIDER
    else process.env.GROUP_TOUR_PROVIDER = previous
  }
})
