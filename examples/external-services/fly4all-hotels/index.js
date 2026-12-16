const BRIDGE = 'http://fly4all-web:9206'

module.exports = async ({ req, res, error }) => {
  const token = process.env.FLY4ALL_BRIDGE_TOKEN
  const operation = process.env.FLY4ALL_HOTEL_OPERATION ?? 'search'
  if (!/^[a-f0-9]{64}$/.test(token ?? '') || !['search', 'details', 'rooms'].includes(operation)) {
    error('The Fly4all browser bridge configuration is invalid')
    return res.json({ type: 'fly4all_not_configured' }, 502)
  }

  const searching = operation === 'search'
  try {
    const response = await fetch(BRIDGE + (searching ? '/search' : '/details'), {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(req.bodyJson?.input ?? {}),
      redirect: 'error',
      signal: AbortSignal.timeout(21_000),
    })

    const output = await response.json()
    if (!response.ok) {
      const status = [400, 410, 422].includes(response.status) ? response.status : 502
      error('Fly4all hotel request failed with HTTP ' + response.status)
      return res.json({ type: output.type ?? 'fly4all_unavailable' }, status)
    }
    const data = operation === 'rooms' ? output.rooms : output.data
    if (!Array.isArray(data) || (searching && typeof output.complete !== 'boolean')) {
      error('The Fly4all browser bridge returned an invalid response')
      return res.json({ type: 'fly4all_invalid_response' }, 502)
    }

    return res.json({
      data: searching ? data.map((hotel) => ({ ...hotel, searchComplete: output.complete })) : data,
    })
  } catch {
    error('The Fly4all browser bridge request failed')
    return res.json({ type: 'fly4all_unavailable' }, 502)
  }
}
