const { createHash } = require('node:crypto')
const { isIP } = require('node:net')

module.exports = async ({ req, res, error }) => {
  const contractId = process.env.IP_CONTRACT_ID
  if (!contractId) {
    error('IP_CONTRACT_ID is missing')
    return res.json({ error: 'Provider configuration is incomplete' }, 503)
  }

  const operationId = (name) =>
    createHash('sha256').update(contractId + ':' + name).digest('hex').slice(0, 32)
  const { endpointId, input } = req.bodyJson
  if (endpointId === operationId('get-ip')) {
    const ip = req.headers['x-appwrite-client-ip']
    if (typeof ip !== 'string' || !isIP(ip)) {
      return res.json({ error: 'Client IP is unavailable' }, 400)
    }
    return res.json({ data: [{ ip }] })
  }

  const country = endpointId === operationId('get-ip-country')
  if (!country && endpointId !== operationId('get-ip-isp')) {
    return res.json({ error: 'Unknown IP operation' }, 400)
  }
  const ip = input?.ip
  if (typeof ip !== 'string' || !isIP(ip)) {
    return res.json({ error: 'Enter an IPv4 or IPv6 address' }, 400)
  }

  try {
    const fields = country
      ? 'success,country_code,country'
      : 'success,connection.isp,connection.asn'
    const url = new URL('https://ipwho.is/' + encodeURIComponent(ip))
    url.searchParams.set('fields', fields)
    const response = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: 'error' })
    if (!response.ok) throw new Error('Upstream request failed')
    const result = await response.json()
    if (result.success !== true) {
      return res.json({ error: 'IP metadata is unavailable' }, 422)
    }
    if (country && typeof result.country_code === 'string' && typeof result.country === 'string') {
      return res.json({ data: [{ ip, countryCode: result.country_code, countryName: result.country }] })
    }
    if (!country && typeof result.connection?.isp === 'string' && result.connection.isp) {
      const { isp, asn } = result.connection
      return res.json({ data: [{ ip, isp, ...(Number.isSafeInteger(asn) && { asn: String(asn) }) }] })
    }
    return res.json({ error: 'IP metadata is unavailable' }, 422)
  } catch {
    error('IP metadata lookup failed')
    return res.json({ error: 'IP metadata service is unavailable' }, 502)
  }
}
