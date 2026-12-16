import { AppwriteException } from '@appwrite.io/console'
import { DateTooltip } from '@/components/global/shared/DateTooltip'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'

type Stage = 'provider' | 'filter'
type RunSample = {
  durationMs: number
  success: boolean
  itemCount: number | null
}
type StageSample = RunSample & { stage: Stage; functionId: string }
export type RunMetrics = RunSample & { stages: StageSample[] }

type StageMetrics = {
  stage: Stage | 'endpoint'
  functionId: string
  requests: number
  succeeded: number
  failed: number
  averageMs: number | null
  minMs: number | null
  maxMs: number | null
  lastMs: number | null
  lastSuccess: boolean | null
  lastItemCount: number | null
  lastAt: string | null
}

export type EndpointMetrics = {
  endpoint: StageMetrics
  providers: StageMetrics[]
  filter: StageMetrics | null
}

export function failedTestMetrics(error: Error | null): RunMetrics | undefined {
  if (
    !(error instanceof AppwriteException) ||
    error.type !== 'external_service_failed'
  ) {
    return
  }

  try {
    const payload = JSON.parse(error.response) as { metrics?: RunMetrics }
    return payload.metrics
  } catch {
    return undefined
  }
}

const cellClass = 'whitespace-nowrap px-3 py-2.5 tabular-nums'

export function ExternalServiceMetrics({
  statistics,
  testRun,
  functions,
  loading,
  refreshing,
  error,
  onRefresh,
}: {
  statistics?: EndpointMetrics
  testRun?: RunMetrics
  functions: { $id: string; name: string }[]
  loading: boolean
  refreshing: boolean
  error: Error | null
  onRefresh: () => void
}) {
  const t = useT()
  const { language } = useI18n()
  const number = new Intl.NumberFormat(language)
  const percent = new Intl.NumberFormat(language, {
    style: 'percent',
    maximumFractionDigits: 1,
  })
  const milliseconds = new Intl.NumberFormat(language, {
    style: 'unit',
    unit: 'millisecond',
    unitDisplay: 'short',
  })
  const seconds = new Intl.NumberFormat(language, {
    style: 'unit',
    unit: 'second',
    unitDisplay: 'short',
    maximumFractionDigits: 2,
  })
  const duration = (ms: number | null) =>
    ms === null
      ? '-'
      : ms >= 1000
        ? seconds.format(ms / 1000)
        : milliseconds.format(ms)
  const status = (success: boolean | null) =>
    success === null ? '-' : success ? t('Succeeded') : t('Failed')
  const functionNames = new Map(functions.map((fn) => [fn.$id, fn.name]))
  const endpoint = statistics?.endpoint
  const providers = statistics
    ? [
        ...statistics.providers,
        ...(statistics.filter ? [statistics.filter] : []),
      ]
    : []
  const total = endpoint
    ? [
        {
          label: t('Endpoint requests'),
          value: number.format(endpoint.requests),
        },
        { label: t('Failed calls'), value: number.format(endpoint.failed) },
        {
          label: t('Success rate'),
          value: endpoint.requests
            ? percent.format(endpoint.succeeded / endpoint.requests)
            : '-',
        },
        { label: t('Average duration'), value: duration(endpoint.averageMs) },
      ]
    : []

  return (
    <section className="space-y-4 rounded-xl border border-border p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t('Provider performance')}</h2>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={refreshing}
          onClick={onRefresh}
        >
          {t('Refresh metrics')}
        </Button>
      </div>
      {loading && (
        <p className="text-sm text-muted-foreground">
          {t('Loading performance metrics…')}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(error, t('Could not load performance metrics.'))}
        </p>
      )}
      {endpoint && (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {total.map(({ label, value }) => (
            <div
              className="rounded-lg border border-border bg-muted/25 p-3"
              key={label}
            >
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {providers.length > 0 && (
        <div className="overflow-auto rounded-lg border border-border">
          <table
            className="w-full text-start text-sm"
            aria-label={t('Provider performance')}
          >
            <thead className="bg-muted/25 text-xs text-muted-foreground">
              <tr>
                {[
                  t('Function'),
                  t('Provider calls'),
                  t('Failed calls'),
                  t('Average duration'),
                  t('Fastest'),
                  t('Slowest'),
                  t('Last call'),
                ].map((label) => (
                  <th
                    key={label}
                    scope="col"
                    className={cellClass + ' text-start font-medium'}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {providers.map((provider) => (
                <tr
                  key={provider.stage + ':' + provider.functionId}
                  className="border-t border-border"
                >
                  <th
                    scope="row"
                    className={cellClass + ' text-start font-medium'}
                  >
                    <bdi>
                      {functionNames.get(provider.functionId) ??
                        provider.functionId}
                    </bdi>
                    {provider.stage === 'filter' && (
                      <div className="text-xs font-normal text-muted-foreground">
                        {t('Result filter')}
                      </div>
                    )}
                  </th>
                  <td className={cellClass}>
                    <bdi>{number.format(provider.requests)}</bdi>
                  </td>
                  <td className={cellClass}>
                    <bdi>{number.format(provider.failed)}</bdi>
                  </td>
                  <td className={cellClass}>
                    <bdi>{duration(provider.averageMs)}</bdi>
                  </td>
                  <td className={cellClass}>
                    <bdi>{duration(provider.minMs)}</bdi>
                  </td>
                  <td className={cellClass}>
                    <bdi>{duration(provider.maxMs)}</bdi>
                  </td>
                  <td className={cellClass}>
                    <bdi>{duration(provider.lastMs)}</bdi>
                    {provider.lastAt && (
                      <div className="mt-1 flex gap-1.5 text-xs text-muted-foreground">
                        <span>{status(provider.lastSuccess)}</span>
                        <DateTooltip date={provider.lastAt} />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {testRun && (
        <div
          className="space-y-2 border-t border-border pt-4"
          aria-label={t('Latest test timing')}
        >
          <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            {t('Latest test timing')}
            <span className="font-normal text-muted-foreground">
              <bdi>{duration(testRun.durationMs)}</bdi> ·{' '}
              {status(testRun.success)}
            </span>
          </h3>
          <ul className="divide-y divide-border text-sm">
            {testRun.stages.map((stage) => (
              <li
                key={stage.stage + ':' + stage.functionId}
                className="flex flex-wrap justify-between gap-2 py-2"
              >
                <span>
                  <bdi>
                    {functionNames.get(stage.functionId) ?? stage.functionId}
                  </bdi>
                  {stage.stage === 'filter' && (
                    <span className="ms-2 text-muted-foreground">
                      {t('Result filter')}
                    </span>
                  )}
                </span>
                <span className="flex gap-2 text-muted-foreground">
                  <bdi>{duration(stage.durationMs)}</bdi>
                  {stage.itemCount === null
                    ? status(stage.success)
                    : t('{count} items').replace(
                        '{count}',
                        number.format(stage.itemCount),
                      )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
