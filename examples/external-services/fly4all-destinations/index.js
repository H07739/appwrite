const ORIGIN = 'https://api.tourscope.site'

function cityRecord(destination) {
  if (typeof destination?.id !== 'string' || typeof destination.name !== 'string' ||
      typeof destination.countryCode !== 'string') return null
  return {
    id: destination.id,
    name: destination.name,
    countryCode: destination.countryCode,
    countryName: typeof destination.countryName === 'string' ? destination.countryName : '',
    source: 'fly4all',
  }
}

function airportRecord(airport) {
  if (typeof airport?.iataCode !== 'string' || !/^[A-Z]{3}$/.test(airport.iataCode) ||
      typeof airport.name !== 'string' || typeof airport.countryCode !== 'string') return null
  return {
    id: airport.iataCode,
    iata: airport.iataCode,
    name: airport.name,
    city: typeof airport.municipality === 'string' ? airport.municipality : '',
    countryCode: airport.countryCode,
    countryName: typeof airport.countryName === 'string' ? airport.countryName : '',
    source: 'fly4all',
  }
}

module.exports = async ({ req, res, error }) => {
  const { input, providerSettings } = req.bodyJson ?? {}
  const lookup = providerSettings?.lookup ?? 'cities'
  if (lookup !== 'cities' && lookup !== 'airports') {
    return res.json({ type: 'fly4all_lookup_invalid_configuration' }, 500)
  }

  const field = lookup === 'cities' ? 'city' : 'query'
  const query = typeof input?.[field] === 'string' ? input[field].trim() : ''
  const countryCode = typeof input?.countryCode === 'string'
    ? input.countryCode.trim().toUpperCase()
    : ''

  if (query.length < 2 || query.length > 80 ||
      (input?.countryCode !== undefined && !/^[A-Z]{2}$/.test(countryCode))) {
    return res.json({
      type: 'invalid_destination_input',
      message: 'Enter a search term and, optionally, a two-letter country code.',
    }, 400)
  }

  const url = new URL(`/common/v1/${lookup}/search`, ORIGIN)
  url.searchParams.set('query', query)
  if (lookup === 'airports') url.searchParams.set('withCities', 'false')

  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })

    if (!response.ok) {
      error(`Fly4all ${lookup} lookup returned HTTP ${response.status}`)
      return res.json({ type: 'fly4all_destination_unavailable' }, 502)
    }

    const result = await response.json()
    if (result?.success !== true || !Array.isArray(result.payload)) {
      error(`Fly4all ${lookup} lookup returned an unexpected response`)
      return res.json({ type: 'fly4all_destination_invalid_response' }, 502)
    }

    const normalize = lookup === 'airports' ? airportRecord : cityRecord
    const data = result.payload
      .map(normalize)
      .filter((record) => record && (!countryCode || record.countryCode === countryCode))
      .slice(0, 25)

    return res.json({ data })
  } catch {
    error(`Fly4all ${lookup} lookup failed`)
    return res.json({ type: 'fly4all_destination_unavailable' }, 502)
  }
}
