const CITY_SEARCH = 'https://api.tourscope.site/common/v1/cities/search'

module.exports = async ({ req, res, error }) => {
  const input = req.bodyJson?.input
  const city = typeof input?.city === 'string' ? input.city.trim() : ''
  const countryCode = typeof input?.countryCode === 'string'
    ? input.countryCode.trim().toUpperCase()
    : ''

  if (city.length < 2 || city.length > 80 ||
      (input?.countryCode !== undefined && !/^[A-Z]{2}$/.test(countryCode))) {
    return res.json({
      type: 'invalid_destination_input',
      message: 'Enter a city name and, optionally, a two-letter country code.',
    }, 400)
  }

  const url = new URL(CITY_SEARCH)
  url.searchParams.set('query', city)

  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })

    if (!response.ok) {
      error('Fly4all destination lookup returned HTTP ' + response.status)
      return res.json({ type: 'fly4all_destination_unavailable' }, 502)
    }

    const result = await response.json()
    if (result?.success !== true || !Array.isArray(result.payload)) {
      error('Fly4all destination lookup returned an unexpected response')
      return res.json({ type: 'fly4all_destination_invalid_response' }, 502)
    }

    const data = result.payload
      .filter((destination) =>
        typeof destination?.id === 'string' &&
        typeof destination.name === 'string' &&
        typeof destination.countryCode === 'string' &&
        (!countryCode || destination.countryCode === countryCode),
      )
      .map((destination) => ({
        id: destination.id,
        name: destination.name,
        countryCode: destination.countryCode,
        countryName: typeof destination.countryName === 'string' ? destination.countryName : '',
        source: 'fly4all',
      }))

    return res.json({ data })
  } catch {
    error('Fly4all destination lookup failed')
    return res.json({ type: 'fly4all_destination_unavailable' }, 502)
  }
}
