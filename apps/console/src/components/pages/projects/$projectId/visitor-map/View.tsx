import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, Download } from 'lucide-react'
import { toast } from 'sonner'
import { CountryMap } from '../analytics/_components/CountryMap'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { getProjectApiEndpoint, sdk } from '@/lib/appwrite/sdk'
import { downloadBlob } from '@/lib/analytics/export/archive'
import { useI18n } from '@/lib/i18n'
import { useT } from '@/lib/i18n/translate'
import { visitorTrackingSnippet } from './tracker'
import {
  formatVisitIp,
  orderVisits,
  scopeVisits,
  summarizeVisits,
  visitorCsv,
  type Visit,
  type VisitOrder,
  type VisitStatus,
} from './visits'

type VisitsResponse = {
  visits: Visit[]
  limit: number
}

const PAGE_SIZE = 25
const filterClass =
  'h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm'

export function View({ projectId }: { projectId: string }) {
  const t = useT()
  const { language } = useI18n()
  const [country, setCountry] = useState('')
  const [host, setHost] = useState('')
  const [status, setStatus] = useState<VisitStatus>('all')
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState<VisitOrder>('recent')
  const [maskIps, setMaskIps] = useState(true)
  const [page, setPage] = useState(0)
  const [showSetup, setShowSetup] = useState(false)
  const visitsQuery = useQuery({
    queryKey: ['visitor-map', projectId],
    queryFn: async (): Promise<VisitsResponse> => {
      const { client } = sdk.forProject(projectId)
      return client.call(
        'get',
        new URL(client.config.endpoint + '/visitor-map/visits'),
      )
    },
    refetchInterval: 15_000,
    gcTime: 0,
  })

  const visits = visitsQuery.data?.visits ?? []
  const regions = new Intl.DisplayNames(language, { type: 'region' })
  const formatCountry = (code: string) =>
    /^[A-Z]{2}$/.test(code) ? (regions.of(code) ?? code) : t('Unknown country')
  const formatStatus = (active: boolean) =>
    active ? t('Active') : t('Inactive')
  const numbers = new Intl.NumberFormat(language)
  const dateTime = new Intl.DateTimeFormat(language, {
    dateStyle: 'short',
    timeStyle: 'short',
  })
  const scoped = scopeVisits(
    visits,
    { host, status, search, maskIps },
    formatCountry,
  )
  const counts = new Map<string, number>()
  for (const visit of scoped) {
    counts.set(visit.country, (counts.get(visit.country) ?? 0) + 1)
  }
  const countries = [
    ...new Set([country, ...visits.map((visit) => visit.country)]),
  ]
    .filter(Boolean)
    .sort((a, b) => formatCountry(a).localeCompare(formatCountry(b), language))
  const hosts = [...new Set([host, ...visits.map((visit) => visit.host)])]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, language))
  const filtered = orderVisits(
    country ? scoped.filter((visit) => visit.country === country) : scoped,
    order,
  )
  const summary = summarizeVisits(filtered)
  const hasFilters = Boolean(
    country || host || status !== 'all' || search.trim(),
  )
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, pages - 1)
  const rows = filtered.slice(
    currentPage * PAGE_SIZE,
    (currentPage + 1) * PAGE_SIZE,
  )
  const snippet = visitorTrackingSnippet(
    getProjectApiEndpoint(projectId),
    projectId,
  )

  function selectCountry(code: string) {
    setCountry(code)
    setPage(0)
  }

  function exportVisits() {
    if (!filtered.length) return
    const csv = visitorCsv(
      filtered,
      [
        t('IP address'),
        t('Country'),
        t('Website'),
        t('Active time (seconds)'),
        t('Last seen (UTC)'),
        t('Status'),
      ],
      formatCountry,
      formatStatus,
      maskIps,
    )
    downloadBlob(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      'visitor-map-' + new Date().toISOString().slice(0, 10) + '.csv',
    )
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{t('Visitor map')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(
              'Recent visits by approximate country, with IP address and time on visible pages.',
            )}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => setShowSetup((current) => !current)}
          aria-expanded={showSetup}
        >
          {t('Connect website')}
        </Button>
      </div>

      {showSetup && (
        <Card>
          <CardHeader>
            <CardTitle>{t('Connect website')}</CardTitle>
            <CardDescription>
              {t(
                'Add your website as a Web platform in this project, then place this snippet before the closing body tag on the pages you want to track.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(snippet)
                  toast.success(t('Tracking snippet copied'))
                } catch {
                  toast.error(t('Could not copy tracking snippet'))
                }
              }}
            >
              <Copy className="size-4" aria-hidden="true" />
              {t('Copy tracking snippet')}
            </Button>
            <pre
              dir="ltr"
              className="max-h-64 overflow-auto rounded-lg bg-muted p-4 text-xs"
            >
              <code>{snippet}</code>
            </pre>
          </CardContent>
        </Card>
      )}

      {visitsQuery.isError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border p-4 text-sm"
        >
          <span>
            {t(
              'Could not load visits. Check your project permissions and try again.',
            )}
          </span>
          <Button variant="outline" onClick={() => void visitsQuery.refetch()}>
            {t('Retry')}
          </Button>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t('Visitors by country')}</CardTitle>
          <CardDescription>{t('Last 24 hours')}</CardDescription>
        </CardHeader>
        <CardContent>
          <CountryMap
            rows={[...counts].map(([value, visitors]) => ({ value, visitors }))}
            height={300}
            formatLabel={formatCountry}
            onSelect={(code) => selectCountry(country === code ? '' : code)}
            isActive={(code) => code === country}
            showValueMenu={false}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>{t('Recent website visits')}</CardTitle>
              {visitsQuery.data && visits.length >= visitsQuery.data.limit && (
                <CardDescription>
                  {t('Showing the most recent visits in the retention window.')}
                </CardDescription>
              )}
            </div>
            <Button
              variant="outline"
              disabled={!filtered.length}
              onClick={exportVisits}
            >
              <Download className="size-4" aria-hidden="true" />
              {t('Export visits as CSV')}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="grid min-w-0 gap-1.5 text-sm font-medium sm:col-span-2 lg:col-span-2">
              {t('Search recent visits')}
              <Input
                type="search"
                dir="auto"
                value={search}
                placeholder={t('Website, country, or displayed IP address')}
                onChange={(event) => {
                  setSearch(event.target.value)
                  setPage(0)
                }}
              />
            </label>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={maskIps}
                onChange={(event) => {
                  setMaskIps(event.target.checked)
                  setSearch('')
                  setPage(0)
                }}
              />
              {t('Mask IP addresses')}
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              {t('Filter by country')}
              <select
                value={country}
                onChange={(event) => selectCountry(event.target.value)}
                className={filterClass}
              >
                <option value="">{t('All countries')}</option>
                {countries.map((code) => (
                  <option key={code} value={code}>
                    {formatCountry(code)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              {t('Filter by website')}
              <select
                value={host}
                onChange={(event) => {
                  setHost(event.target.value)
                  setPage(0)
                }}
                className={filterClass}
              >
                <option value="">{t('All websites')}</option>
                {hosts.map((value) => (
                  <option key={value} value={value} dir="ltr">
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              {t('Filter by visit status')}
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as VisitStatus)
                  setPage(0)
                }}
                className={filterClass}
              >
                <option value="all">{t('All statuses')}</option>
                <option value="active">{t('Active')}</option>
                <option value="inactive">{t('Inactive')}</option>
              </select>
            </label>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              {t('Sort visits')}
              <select
                value={order}
                onChange={(event) => {
                  setOrder(event.target.value as VisitOrder)
                  setPage(0)
                }}
                className={filterClass}
              >
                <option value="recent">{t('Most recently seen')}</option>
                <option value="oldest">{t('Least recently seen')}</option>
                <option value="longest">{t('Longest active time')}</option>
                <option value="shortest">{t('Shortest active time')}</option>
              </select>
            </label>
          </div>
          {visitsQuery.data && (
            <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/25 p-3 sm:grid-cols-4">
              <div>
                <dt className="text-xs text-muted-foreground">
                  {t('Matching visits')}
                </dt>
                <dd className="font-semibold tabular-nums">
                  {numbers.format(summary.visits)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">
                  {t('Currently active visits')}
                </dt>
                <dd className="font-semibold tabular-nums">
                  {numbers.format(summary.active)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">
                  {t('Websites in results')}
                </dt>
                <dd className="font-semibold tabular-nums">
                  {numbers.format(summary.websites)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">
                  {t('Average active time')}
                </dt>
                <dd className="font-semibold tabular-nums">
                  {summary.averageActiveSeconds === null ? (
                    '-'
                  ) : (
                    <>
                      {numbers.format(Math.round(summary.averageActiveSeconds))}{' '}
                      {t('seconds')}
                    </>
                  )}
                </dd>
              </div>
            </dl>
          )}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('IP address')}</TableHead>
                <TableHead>{t('Country')}</TableHead>
                <TableHead>{t('Website')}</TableHead>
                <TableHead>{t('Active time')}</TableHead>
                <TableHead>{t('Last seen')}</TableHead>
                <TableHead>{t('Status')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((visit) => (
                <TableRow key={visit.id}>
                  <TableCell>
                    <code dir="ltr">{formatVisitIp(visit.ip, maskIps)}</code>
                  </TableCell>
                  <TableCell>{formatCountry(visit.country)}</TableCell>
                  <TableCell>
                    <bdi>{visit.host}</bdi>
                  </TableCell>
                  <TableCell>
                    {numbers.format(visit.activeSeconds)} {t('seconds')}
                  </TableCell>
                  <TableCell>
                    {dateTime.format(visit.lastSeenAt * 1000)}
                  </TableCell>
                  <TableCell>{formatStatus(visit.active)}</TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="py-8 text-center text-muted-foreground"
                  >
                    {visitsQuery.isPending
                      ? t('Loading visits…')
                      : hasFilters
                        ? t('No visits match your filters.')
                        : t('No visits recorded yet.')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {pages > 1 && (
            <div className="mt-4 flex items-center justify-between gap-3">
              <Button
                variant="outline"
                disabled={currentPage === 0}
                onClick={() => setPage(currentPage - 1)}
              >
                {t('Previous')}
              </Button>
              <span className="text-sm text-muted-foreground">
                {numbers.format(currentPage + 1)} / {numbers.format(pages)}
              </span>
              <Button
                variant="outline"
                disabled={currentPage + 1 >= pages}
                onClick={() => setPage(currentPage + 1)}
              >
                {t('Next')}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
