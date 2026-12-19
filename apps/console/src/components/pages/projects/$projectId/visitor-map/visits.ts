import { toCsv } from '@/lib/analytics/export/csv'

export type Visit = {
  id: string
  ip: string
  country: string
  host: string
  activeSeconds: number
  lastSeenAt: number
  active: boolean
}

export type VisitStatus = 'all' | 'active' | 'inactive'
export type VisitOrder = 'recent' | 'oldest' | 'longest' | 'shortest'

type VisitScope = {
  host: string
  status: VisitStatus
  search: string
  maskIps: boolean
}

export function formatVisitIp(ip: string, maskIps: boolean): string {
  if (!maskIps) return ip
  const ipv4 = /^(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}$/.exec(ip)
  if (ipv4) return ipv4[1] + '.x'
  if (ip.includes(':') && /^[a-f0-9:.]+$/i.test(ip)) {
    const leadingGroups = ip.split('::', 1)[0]?.split(':').slice(0, 3) ?? []
    if (
      leadingGroups.length &&
      leadingGroups.every((group) => /^[a-f0-9]{1,4}$/i.test(group))
    ) {
      return leadingGroups.join(':') + ':…'
    }
  }
  return '…'
}

export function scopeVisits(
  visits: readonly Visit[],
  { host, status, search, maskIps }: VisitScope,
  formatCountry: (code: string) => string,
): Visit[] {
  const query = search.trim().toLowerCase()
  return visits.filter((visit) => {
    if (host && visit.host !== host) return false
    if (status !== 'all' && visit.active !== (status === 'active')) return false
    return (
      !query ||
      [
        visit.host,
        visit.country,
        formatCountry(visit.country),
        formatVisitIp(visit.ip, maskIps),
      ].some((value) => value.toLowerCase().includes(query))
    )
  })
}

export function orderVisits(
  visits: readonly Visit[],
  order: VisitOrder,
): Visit[] {
  return [...visits].sort((left, right) => {
    const byTime = right.lastSeenAt - left.lastSeenAt
    if (order === 'oldest') return -byTime
    const byDuration = right.activeSeconds - left.activeSeconds
    if (order === 'longest') return byDuration || byTime
    if (order === 'shortest') return -byDuration || byTime
    return byTime
  })
}

export function summarizeVisits(visits: readonly Visit[]) {
  let active = 0
  let seconds = 0
  const hosts = new Set<string>()
  for (const visit of visits) {
    if (visit.active) active++
    seconds += visit.activeSeconds
    hosts.add(visit.host)
  }
  return {
    visits: visits.length,
    active,
    websites: hosts.size,
    averageActiveSeconds: visits.length ? seconds / visits.length : null,
  }
}

function guardSpreadsheetText(text: string): string {
  // Spreadsheet formula markers also occur after whitespace or in full-width form.
  return /^[\t\r\n]|^[\s\p{Cf}]*[=+\-@＝＋－＠]/u.test(text) ? "'" + text : text
}

export function visitorCsv(
  visits: readonly Visit[],
  columns: [string, string, string, string, string, string],
  formatCountry: (code: string) => string,
  formatStatus: (active: boolean) => string,
  maskIps: boolean,
): string {
  return toCsv(
    columns.map(guardSpreadsheetText),
    visits.map((visit) => {
      const seen = new Date(visit.lastSeenAt * 1000)
      return [
        guardSpreadsheetText(formatVisitIp(visit.ip, maskIps)),
        guardSpreadsheetText(formatCountry(visit.country)),
        guardSpreadsheetText(visit.host),
        visit.activeSeconds,
        Number.isNaN(seen.getTime()) ? '' : seen.toISOString(),
        guardSpreadsheetText(formatStatus(visit.active)),
      ]
    }),
  )
}
