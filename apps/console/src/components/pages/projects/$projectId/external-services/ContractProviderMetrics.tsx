import { useState } from 'react'
import { skipToken, useQuery } from '@tanstack/react-query'
import { CodeSnippetCopyButton } from '@/components/global/shared/CodeSnippetCopyButton'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import type { Operation } from './Contracts'

export type ProviderMetrics = {
  requests: number
  succeeded: number
  failed: number
  averageMs: number | null
  minMs: number | null
  maxMs: number | null
  recent: {
    at: string
    durationMs: number
    totalMs: number
    success: boolean
    itemCount: number | null
    errorCode: string | null
    statusCode: number | null
    functionId: string
    correlationId: string
  }[]
}

const errors: Readonly<Record<string, string>> = {
  timeout: 'Provider timed out',
  unavailable: 'Provider Function unavailable',
  input_rejected: 'Provider rejected the input',
  execution_failed: 'Provider execution failed',
  invalid_output: 'Result did not match the contract',
  result_limit: 'Result exceeded the allowed size',
}

export function ContractProviderMetrics({
  operations,
  queryKey,
  read,
}: {
  operations: Operation[]
  queryKey: readonly string[]
  read: (operationId: string) => Promise<ProviderMetrics>
}) {
  const t = useT()
  const { language } = useI18n()
  const [refresh, setRefresh] = useState(false)
  const [failuresOnly, setFailuresOnly] = useState(false)
  const [trace, setTrace] = useState('')
  const [selected, setSelected] = useState('')
  const operation =
    operations.find(({ id }) => id === selected) ?? operations[0]
  const metrics = useQuery({
    queryKey: [...queryKey, operation?.id],
    refetchInterval: refresh && operation ? 30_000 : false,
    queryFn: operation ? () => read(operation.id) : skipToken,
  })
  const sample = metrics.data
  const query = trace.trim().toLowerCase()
  const runs = sample?.recent.filter(
    (run) =>
      (!failuresOnly || !run.success) &&
      run.correlationId.toLowerCase().includes(query),
  )
  const rate = new Intl.NumberFormat(language, {
    style: 'percent',
    maximumFractionDigits: 1,
  })
  const duration = (milliseconds: number | null) =>
    milliseconds === null ? '—' : `${milliseconds} ${t('ms')}`

  if (!operation)
    return (
      <p className="text-sm text-muted-foreground">{t('No operations yet')}</p>
    )

  return (
    <section
      className="space-y-4 rounded-lg border border-border p-4"
      aria-label={t('Provider performance')}
    >
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-0 flex-1 gap-2 text-sm">
          {t('Operation to analyze')}
          <select
            className="min-h-10 w-full min-w-0 rounded-md border border-border bg-background px-3"
            value={operation.id}
            onChange={(event) => {
              setSelected(event.target.value)
              setTrace('')
              setFailuresOnly(false)
            }}
          >
            {operations.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="button"
          variant="outline"
          disabled={metrics.isFetching}
          onClick={() => void metrics.refetch()}
        >
          {t('Refresh')}
        </Button>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={refresh}
          onChange={(event) => setRefresh(event.target.checked)}
        />
        {t('Refresh every 30 seconds')}
      </label>
      {metrics.isPending && <p role="status">{t('Loading…')}</p>}
      {metrics.error && (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(metrics.error)}
        </p>
      )}
      {sample?.requests === 0 && (
        <p className="text-sm text-muted-foreground">
          {t('No runs recorded for this provider and operation yet.')}
        </p>
      )}
      {sample && sample.requests > 0 && (
        <>
          <div className="space-y-1">
            <div className="flex justify-between gap-2 text-sm">
              <span>{t('Success rate')}</span>
              <bdi className="font-medium tabular-nums">
                {rate.format(sample.succeeded / sample.requests)}
              </bdi>
            </div>
            <progress
              aria-label={t('Success rate')}
              max={sample.requests}
              value={sample.succeeded}
              className="block h-2 w-full accent-emerald-600"
            />
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[
              [t('Total requests'), sample.requests],
              [t('Successful requests'), sample.succeeded],
              [t('Failed requests'), sample.failed],
              [t('Average duration'), duration(sample.averageMs)],
              [t('Shortest duration'), duration(sample.minMs)],
              [t('Longest duration'), duration(sample.maxMs)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-md bg-muted p-3">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="mt-1 text-sm font-semibold">
                  <bdi>{value}</bdi>
                </dd>
              </div>
            ))}
          </dl>
          <div className="space-y-2">
            <h4 className="text-sm font-semibold">
              {t('Recent provider runs')}
            </h4>
            <div className="flex flex-wrap items-center gap-3">
              <Input
                type="search"
                className="min-w-0 grow basis-48"
                dir="auto"
                aria-label={t('Search by correlation ID')}
                placeholder={t('Search by correlation ID')}
                value={trace}
                onInput={(event) => setTrace(event.currentTarget.value)}
              />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={failuresOnly}
                  onChange={(event) => setFailuresOnly(event.target.checked)}
                />
                {t('Show failures only')}
              </label>
            </div>
            {runs?.length === 0 && (
              <p role="status" className="text-sm text-muted-foreground">
                {t('No matching runs in the recent history.')}
              </p>
            )}
            <ul className="space-y-2">
              {runs?.map((run) => (
                <li
                  className="space-y-1 rounded-md border border-border p-3 text-sm"
                  key={run.correlationId}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span
                      className={
                        run.success
                          ? 'font-medium'
                          : 'font-medium text-destructive'
                      }
                    >
                      {run.success
                        ? t('Succeeded')
                        : t(
                            errors[run.errorCode ?? ''] ??
                              'Provider execution failed',
                          )}
                    </span>
                    <time
                      dateTime={run.at}
                      className="text-xs text-muted-foreground"
                    >
                      {new Date(run.at).toLocaleString(language)}
                    </time>
                  </div>
                  <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    <div className="flex gap-1">
                      <dt>{t('Provider duration')}</dt>
                      <dd>
                        <bdi>{duration(run.durationMs)}</bdi>
                      </dd>
                    </div>
                    <div className="flex gap-1">
                      <dt>{t('Total duration')}</dt>
                      <dd>
                        <bdi>{duration(run.totalMs)}</bdi>
                      </dd>
                    </div>
                    {run.itemCount !== null && (
                      <div className="flex gap-1">
                        <dt>{t('Result count')}</dt>
                        <dd>{run.itemCount}</dd>
                      </div>
                    )}
                    {run.statusCode !== null && (
                      <div className="flex gap-1">
                        <dt>HTTP</dt>
                        <dd>{run.statusCode}</dd>
                      </div>
                    )}
                    <div className="flex min-w-0 gap-1">
                      <dt className="shrink-0">{t('Function ID')}</dt>
                      <dd className="break-all" dir="ltr">
                        {run.functionId}
                      </dd>
                    </div>
                  </dl>
                  <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                    {t('Correlation ID')}
                    <code className="break-all" dir="ltr">
                      {run.correlationId}
                    </code>
                    <CodeSnippetCopyButton content={run.correlationId} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  )
}
