// Run with Bun. No session, project data, or API keys are required.
const origin = new URL(process.argv[2] ?? 'http://localhost:8080')
if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
  throw new Error('Expected an HTTP(S) origin without credentials')
}
const repeat = Number(process.argv[3] ?? 1)
const seconds = Number(process.argv[4] ?? 120)
if (!Number.isSafeInteger(repeat) || repeat < 1 || !Number.isSafeInteger(seconds) || seconds < 30) {
  throw new Error('Expected a positive number of samples and an interval of at least 30 seconds')
}

async function checkHTTP(path, validate) {
  const response = await fetch(new URL(path, origin), {
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
    cache: 'no-store',
  })
  return response.status === 200 && validate(await response.text())
}

function checkRealtime() {
  const url = new URL('/v1/realtime?project=console&channels%5B%5D=account', origin)
  url.protocol = origin.protocol === 'https:' ? 'wss:' : 'ws:'
  return new Promise((resolve) => {
    const socket = new WebSocket(url, { headers: { Origin: origin.origin } })
    const timer = setTimeout(() => finish(false), 10000)
    function finish(ok) {
      clearTimeout(timer)
      resolve(ok)
      socket.close()
    }
    socket.onmessage = ({ data }) => {
      try {
        finish(JSON.parse(data).type === 'connected')
      } catch {
        finish(false)
      }
    }
    socket.onerror = () => finish(false)
    socket.onclose = () => finish(false)
  })
}

const probes = {
  api: () => checkHTTP('/v1/health/version', (body) => Boolean(JSON.parse(body).version)),
  console: () => checkHTTP('/health', (body) => body.trim() === 'OK'),
  realtime: checkRealtime,
}

let failures = 0
for (let sample = 1; sample <= repeat; sample++) {
  const started = Date.now()
  const result = await Promise.all(Object.entries(probes).map(async ([name, probe]) => {
    const start = performance.now()
    const ok = await Promise.resolve().then(probe).catch(() => false)
    if (!ok) failures++
    return [name, { ok, ms: Math.round(performance.now() - start) }]
  }))
  console.log(JSON.stringify({ at: new Date(started), sample, ...Object.fromEntries(result) }))
  if (sample < repeat) await Bun.sleep(Math.max(0, started + seconds * 1000 - Date.now()))
}
if (failures) process.exitCode = 1
