import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { CountryMap } from '../analytics/_components/CountryMap'
import { Button } from '@/components/ui/button'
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
import { useI18n } from '@/lib/i18n'
import { useT } from '@/lib/i18n/translate'
import { visitorTrackingSnippet } from './tracker'

type Visit = {
  id: string
  ip: string
  country: string
  host: string
  activeSeconds: number
  lastSeenAt: number
  active: boolean
}

type VisitsResponse = {
  visits: Visit[]
  limit: number
}

const PAGE_SIZE = 25

export function View({ projectId }: { projectId: string }) {
  const t = useT()
  const { language } = useI18n()
  const [country, setCountry] = useState('')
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
  const counts = new Map<string, number>()
  for (const visit of visits) {
    counts.set(visit.country, (counts.get(visit.country) ?? 0) + 1)
  }
  const regions = new Intl.DisplayNames(language, { type: 'region' })
  const formatCountry = (code: string) =>
    /^[A-Z]{2}$/.test(code) ? (regions.of(code) ?? code) : t('Unknown country')
  const numbers = new Intl.NumberFormat(language)
  const dateTime = new Intl.DateTimeFormat(language, {
    dateStyle: 'short',
    timeStyle: 'short',
  })
  const filtered = country
    ? visits.filter((visit) => visit.country === country)
    : visits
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
            <select
              aria-label={t('Filter by country')}
              value={country}
              onChange={(event) => selectCountry(event.target.value)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            >
              <option value="">{t('All countries')}</option>
              {[...counts.keys()]
                .sort((a, b) =>
                  formatCountry(a).localeCompare(formatCountry(b), language),
                )
                .map((code) => (
                  <option key={code} value={code}>
                    {formatCountry(code)}
                  </option>
                ))}
            </select>
          </div>
        </CardHeader>
        <CardContent>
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
                    <code dir="ltr">{visit.ip}</code>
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
                  <TableCell>
                    {visit.active ? t('Active') : t('Inactive')}
                  </TableCell>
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
