import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { useT } from '@/lib/i18n/translate'
import type { RunMetrics } from './ExternalServiceMetrics'

type ResultColumn = {
  title?: string
  description?: string
  'x-hidden'?: boolean
  'x-currency'?: string
}

export type ResultSchema = {
  title?: string
  description?: string
  properties?: Record<string, ResultColumn>
}

type ResultRow = Record<string, unknown>
export type TestResponse = {
  data: ResultRow[]
  metrics?: RunMetrics
  status?: 'complete' | 'partial' | 'failed'
  failedProviders?: number
}

const rowsPerPage = 25

function getColumns(schema: ResultSchema, rows: ResultRow[]) {
  const properties = Object.entries(schema.properties ?? {})
  if (properties.length > 0) {
    return properties.filter(([, column]) => !column['x-hidden'])
  }

  const keys = new Set(rows.flatMap((row) => Object.keys(row)))
  return Array.from(keys, (key): [string, ResultColumn] => [key, {}])
}

function readValue(row: ResultRow, key: string) {
  return Object.hasOwn(row, key) ? row[key] : undefined
}

export function ExternalServiceTestResult({
  result,
  schema,
}: {
  result: TestResponse
  schema: ResultSchema
}) {
  const t = useT()
  const { language } = useI18n()
  const [page, setPage] = useState(0)
  const { data } = result
  const pageCount = Math.ceil(data.length / rowsPerPage)
  const currentPage = Math.min(page, Math.max(0, pageCount - 1))
  const firstRow = currentPage * rowsPerPage
  const rows = data.slice(firstRow, firstRow + rowsPerPage)
  const columns = getColumns(schema, data)
  const heading = schema.title
    ? translateLabel(schema.title)
    : t('Test results')
  const formatNumber = new Intl.NumberFormat(language, {
    maximumSignificantDigits: 21,
  })

  function translateLabel(label: string) {
    const localized = t(label)
    return typeof localized === 'string' ? localized : label
  }

  function renderCell(value: unknown, currency: unknown) {
    if (value === undefined)
      return <span className="text-muted-foreground">-</span>
    if (typeof value === 'boolean') return value ? t('Yes') : t('No')
    if (typeof value === 'number') {
      const amount =
        typeof currency === 'string' && /^[A-Z]{3}$/.test(currency)
          ? new Intl.NumberFormat(language, {
              style: 'currency',
              currency,
              maximumFractionDigits: 3,
            }).format(value)
          : formatNumber.format(value)
      return <bdi className="whitespace-nowrap tabular-nums">{amount}</bdi>
    }
    if (typeof value === 'string') {
      return (
        <bdi className="whitespace-pre-wrap [overflow-wrap:anywhere]">
          {value}
        </bdi>
      )
    }
    return (
      <code
        dir="ltr"
        className="whitespace-pre-wrap text-xs [overflow-wrap:anywhere]"
      >
        {JSON.stringify(value)}
      </code>
    )
  }

  return (
    <div className="space-y-3" role="region" aria-label={heading}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{heading}</h3>
        {(data.length === 0 || columns.length > 0) && (
          <span className="text-sm text-muted-foreground" role="status">
            {data.length > 0
              ? t('Rows {first}–{last} of {total}')
                  .replace('{first}', formatNumber.format(firstRow + 1))
                  .replace(
                    '{last}',
                    formatNumber.format(firstRow + rows.length),
                  )
                  .replace('{total}', formatNumber.format(data.length))
              : t('No results found')}
          </span>
        )}
      </div>
      {schema.description && (
        <p className="text-sm text-muted-foreground">
          {translateLabel(schema.description)}
        </p>
      )}
      {data.length > 0 && columns.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {t('No columns to display.')}
        </p>
      )}
      {data.length > 0 && columns.length > 0 && (
        <div className="max-h-[30rem] max-w-full overflow-auto rounded-lg border border-border bg-card">
          <table className="w-max min-w-full text-sm">
            <thead className="sticky top-0 bg-card text-muted-foreground">
              <tr>
                {columns.map(([key, column]) => (
                  <th
                    key={key}
                    scope="col"
                    title={
                      column.description
                        ? translateLabel(column.description)
                        : undefined
                    }
                    className="max-w-64 whitespace-nowrap px-3 py-2 text-start font-medium"
                  >
                    {column.title ? (
                      translateLabel(column.title)
                    ) : (
                      <bdi>{key}</bdi>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={firstRow + index} className="border-t border-border">
                  {columns.map(([key, column]) => (
                    <td key={key} className="max-w-96 px-3 py-2 align-top">
                      {renderCell(
                        readValue(row, key),
                        column['x-currency']
                          ? readValue(row, column['x-currency'])
                          : undefined,
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pageCount > 1 && columns.length > 0 && (
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            {t('Previous page')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={currentPage + 1 === pageCount}
            onClick={() => setPage(currentPage + 1)}
          >
            {t('Next page')}
          </Button>
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-sm text-muted-foreground">
          {t('View JSON response')}
        </summary>
        <pre
          dir="ltr"
          className="mt-2 max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs"
        >
          {JSON.stringify(result, null, 2)}
        </pre>
      </details>
    </div>
  )
}
