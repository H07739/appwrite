const SEARCH = 'http://fly4all-web:9206/search'

module.exports = async ({ req, res, error }) => {
  const token = process.env.FLY4ALL_BRIDGE_TOKEN
  if (!/^[a-f0-9]{64}$/.test(token ?? '')) {
    error('The Fly4all browser bridge token is missing')
    return res.json({ type: 'fly4all_not_configured' }, 502)
  }

  try {
    const response = await fetch(SEARCH, {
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
      const status = response.status === 400 || response.status === 422 ? response.status : 502
      error('Fly4all guest search failed with HTTP ' + response.status)
      return res.json({ type: output.type ?? 'fly4all_search_unavailable' }, status)
    }
    if (!Array.isArray(output.data) || typeof output.complete !== 'boolean') {
      error('The Fly4all browser bridge returned an invalid response')
      return res.json({ type: 'fly4all_invalid_response' }, 502)
    }

    return res.json({
      data: output.data.map((hotel) => ({ ...hotel, searchComplete: output.complete })),
    })
  } catch {
    error('The Fly4all browser bridge request failed')
    return res.json({ type: 'fly4all_search_unavailable' }, 502)
  }
}
