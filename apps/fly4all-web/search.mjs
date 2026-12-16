export const WEBSITE = 'https://fly4all.com'
export const CATALOG = 'https://api.tourscope.site'
export const SEARCH = '/public/v1/hotels/search'
const BROWSER_TIMEOUT = 18_500
const DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

export class SearchError extends Error {
  constructor(type, status) {
    super(type)
    this.type = type
    this.status = status
  }
}

function parseDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new SearchError('invalid_search_dates', 400)
  }
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new SearchError('invalid_search_dates', 400)
  }
  return date
}

export function validateInput(value) {
  const city = typeof value?.city === 'string' ? value.city.trim() : ''
  const nationality = value?.nationality === undefined
    ? 'Iraq'
    : typeof value.nationality === 'string' ? value.nationality.trim() : ''
  const adults = value?.adults ?? 1
  if (city.length < 2 || city.length > 80 || nationality.length < 2 || nationality.length > 60 ||
      !Number.isInteger(adults) || adults < 1 || adults > 6) {
    throw new SearchError('invalid_hotel_search', 400)
  }

  const from = parseDate(value?.checkIn)
  const until = parseDate(value?.checkOut)
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z')
  if (from < today || until <= from) {
    throw new SearchError('invalid_search_dates', 400)
  }

  return { city, nationality, adults, from, until }
}

async function selectDestination(page, city) {
  await page.getByText('Destination', { exact: true }).filter({ visible: true }).first().click()
  const dialog = page.getByRole('dialog').filter({ visible: true }).last()
  const popular = dialog.getByText(city, { exact: true }).filter({ visible: true }).first()
  if (await popular.isVisible()) {
    await popular.click()
    return
  }
  await dialog.getByRole('textbox', { name: 'Destination' }).fill(city)
  try {
    await popular.click({ timeout: 4500 })
  } catch {
    throw new SearchError('destination_not_found', 422)
  }
}

async function selectNationality(page, country) {
  const field = page.getByText('Nationality', { exact: true }).filter({ visible: true }).first()
  const button = field.locator('xpath=ancestor::button[1]')
  if ((await button.innerText()).split('\n').some(line => line.trim().toLowerCase() === country.toLowerCase())) {
    return
  }
  await field.click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('input').filter({ visible: true }).first().fill(country)
  try {
    await dialog.getByText(country, { exact: false }).filter({ visible: true }).first().click({ timeout: 3500 })
  } catch {
    throw new SearchError('nationality_not_found', 422)
  }
}

async function selectDay(dialog, date) {
  const month = dialog.getByRole('heading', { name: DATE_FORMAT.format(date), exact: true }).filter({ visible: true }).first()
  for (let i = 0; i < 12 && !await month.isVisible(); i++) {
    const next = dialog.locator('button').filter({
      has: dialog.locator('svg.lucide-chevron-right'),
      visible: true,
    }).last()
    if (!await next.isVisible()) break
    await next.click()
  }
  if (!await month.isVisible()) throw new SearchError('date_not_in_calendar', 422)

  const grid = month.locator('xpath=../..')
  try {
    await grid.getByText(String(date.getUTCDate()), { exact: true }).filter({ visible: true }).first().click({ timeout: 2000 })
  } catch {
    throw new SearchError('date_not_in_calendar', 422)
  }
}

async function selectDates(page, from, until) {
  await page.getByText('Check-in', { exact: true }).filter({ visible: true }).first().click()
  const dialog = page.getByRole('dialog').filter({ visible: true }).last()
  await selectDay(dialog, from)
  await selectDay(dialog, until)
}

async function selectAdults(page, adults) {
  if (adults === 1) return
  await page.getByText('Rooms', { exact: true }).filter({ visible: true }).first().click()
  const dialog = page.getByRole('dialog').filter({ visible: true }).last()
  const control = dialog.getByText('Adults', { exact: true }).locator('xpath=../..')
  const increase = control.getByRole('button').last()
  for (let i = 1; i < adults; i++) await increase.click()
  await dialog.getByRole('button', { name: 'Done', exact: true }).click()
}

export function normalizeResult(payload, criteria) {
  if (!Array.isArray(payload?.hotels) || typeof payload.isComplete !== 'boolean') {
    throw new SearchError('fly4all_result_invalid', 502)
  }

  const data = []
  for (const row of payload.hotels) {
    const currency = row?.currency?.code
    if (typeof row?.id !== 'string' || typeof row.hotelName !== 'string' ||
        !Number.isFinite(row.cheapestPrice) || row.cheapestPrice < 0 ||
        !Number.isFinite(row.cheapestNightlyPrice) || row.cheapestNightlyPrice < 0 ||
        typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
      continue
    }
    data.push({
      id: row.id,
      name: row.hotelName,
      city: typeof row.city === 'string' && row.city ? row.city : criteria.city,
      checkIn: criteria.from.toISOString().slice(0, 10),
      checkOut: criteria.until.toISOString().slice(0, 10),
      price: row.cheapestPrice,
      nightlyPrice: row.cheapestNightlyPrice,
      currency,
      source: 'fly4all',
    })
  }

  if (payload.hotels.length && !data.length) throw new SearchError('fly4all_result_invalid', 502)
  return { data, complete: payload.isComplete }
}

export async function searchHotels(browser, criteria) {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 1366, height: 850 },
    timezoneId: 'Asia/Baghdad',
    serviceWorkers: 'block',
  })
  const timer = setTimeout(() => { void context.close().catch(() => {}) }, BROWSER_TIMEOUT)

  try {
    await context.route('**/*', async route => {
      const request = route.request()
      const url = new URL(request.url())
      if (![WEBSITE, CATALOG].includes(url.origin) || ['image', 'media', 'font'].includes(request.resourceType())) {
        return route.abort()
      }
      return route.continue()
    })

    const page = await context.newPage()
    page.setDefaultTimeout(3500)
    await page.goto(WEBSITE + '/?service=hotels', { waitUntil: 'domcontentloaded', timeout: 7000 })
    // The server-rendered destination exists before the calendar and guest controls hydrate.
    await page.waitForFunction(() => Array.from(document.querySelectorAll('button'))
      .some(button => button.innerText.includes('Destination') && button.innerText.trim() !== 'Destination'),
      null, { timeout: 5200 },
    ).catch(() => {})

    await selectDestination(page, criteria.city)
    await selectDates(page, criteria.from, criteria.until)
    await selectNationality(page, criteria.nationality)
    await selectAdults(page, criteria.adults)

    const search = page.waitForResponse(response => {
      const url = new URL(response.url())
      return url.origin === CATALOG && url.pathname === SEARCH && response.request().method() === 'POST'
    }, { timeout: 8500 })
    // Listen before selecting the guest option. Some results arrive immediately after search creation.
    const results = page.waitForResponse(response => {
      const url = new URL(response.url())
      return url.origin === CATALOG && /^\/public\/v1\/hotels\/search\/[a-zA-Z0-9-]+\/results$/.test(url.pathname)
    }, { timeout: 12_000 })
    void search.catch(() => {})
    void results.catch(() => {})

    await page.getByRole('button', { name: 'Search', exact: true }).filter({ visible: true }).first().click()
    const guest = page.getByRole('button', { name: 'Continue as guest', exact: true })
    if (await guest.waitFor({ timeout: 1800 }).then(() => true, () => false)) await guest.click()

    const started = await search
    if (!started.ok()) throw new SearchError('fly4all_search_unavailable', 502)
    const submitted = started.request().postDataJSON()
    if (submitted?.checkIn !== criteria.from.toISOString().slice(0, 10) ||
        submitted?.checkOut !== criteria.until.toISOString().slice(0, 10) ||
        submitted?.rooms?.length !== 1 || submitted.rooms[0].adults !== criteria.adults) {
      throw new SearchError('fly4all_search_mismatch', 502)
    }
    const searchId = (await started.json()).payload?.searchId
    const response = await results
    if (typeof searchId !== 'string' ||
        new URL(response.url()).pathname !== SEARCH + '/' + encodeURIComponent(searchId) + '/results' ||
        !response.ok()) {
      throw new SearchError('fly4all_search_unavailable', 502)
    }

    const result = await response.json()
    if (result.success !== true) throw new SearchError('fly4all_result_invalid', 502)
    const normalized = normalizeResult(result.payload, criteria)
    if (!normalized.complete && normalized.data.length === 0) {
      throw new SearchError('fly4all_search_pending', 504)
    }
    return { ...normalized, searchId }
  } finally {
    clearTimeout(timer)
    await context.close().catch(() => {})
  }
}
