const DAY_MS = 24 * 60 * 60 * 1000

export const expiryFilters = [
  'all',
  'expired',
  'within7',
  'within30',
  'never',
] as const
export type ExpiryFilter = (typeof expiryFilters)[number]

type KeyExpiration = { expire: string | null }

function expirationTime(expire: string | null): number | null {
  return expire?.trim() ? Date.parse(expire) : null
}

export function matchesKeyExpiration(
  expire: KeyExpiration['expire'],
  filter: ExpiryFilter,
  now: number,
): boolean {
  if (filter === 'all') return true
  const timestamp = expirationTime(expire)
  if (timestamp === null) return filter === 'never'
  const remaining = timestamp - now
  if (filter === 'expired') return remaining < 0
  if (filter === 'never' || remaining < 0) return false
  return remaining <= (filter === 'within7' ? 7 : 30) * DAY_MS
}

export function summarizeKeyExpirations(
  keys: readonly KeyExpiration[],
  now: number,
) {
  const counts: Record<ExpiryFilter, number> = {
    all: keys.length,
    expired: 0,
    within7: 0,
    within30: 0,
    never: 0,
  }
  let nearest: number | null = null
  for (const { expire } of keys) {
    const timestamp = expirationTime(expire)
    if (timestamp === null) {
      counts.never++
      continue
    }
    if (!Number.isFinite(timestamp)) continue
    const remaining = timestamp - now
    if (remaining < 0) {
      counts.expired++
      continue
    }
    if (remaining <= 7 * DAY_MS) counts.within7++
    if (remaining <= 30 * DAY_MS) counts.within30++
    if (nearest === null || timestamp < nearest) nearest = timestamp
  }
  return { counts, nearest }
}
