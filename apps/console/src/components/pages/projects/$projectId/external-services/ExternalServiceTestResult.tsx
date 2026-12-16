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

export type ResultOperation = {
  endpointId: string
  label: string
  field: string
  providerIds?: string[]
}

export type ResultSchema = {
  title?: string
  description?: string
  properties?: Record<string, ResultColumn>
  'x-operations'?: ResultOperation[]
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
  operations = [],
  onOpen,
}: {
  result: TestResponse
  schema: ResultSchema
  operations?: ResultOperation[]
  onOpen?: (
    operation: ResultOperation,
    value: string,
    providerId?: string,
  ) => void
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
  const showActions = operations.length > 0 && !!onOpen
  const hasColumns = columns.length > 0 || showActions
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
      if (value.startsWith('https://') && URL.canParse(value)) {
        return (
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline"
          >
            {t('Open link')}
          </a>
        )
      }
      return (
        <bdi className="whitespace-pre-wrap [overflow-wrap:anywhere]">
          {value}
        </bdi>
      )
    }
    if (
      Array.isArray(value) &&
      value.length > 0 &&
      value.every(
        (item) =>
          item &&
          typeof item === 'object' &&
          typeof item.day === 'number' &&
          typeof item.title === 'string',
      )
    ) {
      return (
        <ol className="min-w-56 space-y-2">
          {value.map((item, index) => (
            <li key={index} className="flex gap-2">
              <bdi className="font-medium">
                {formatNumber.format(item.day)}.
              </bdi>
              <bdi>{item.title}</bdi>
            </li>
          ))}
        </ol>
      )
    }
    if (
      Array.isArray(value) &&
      value.every((item) => typeof item === 'string')
    ) {
      if (value.length === 0)
        return <span className="text-muted-foreground">-</span>
      return (
        <ul className="min-w-32 space-y-1">
          {value.map((item, index) => (
            <li key={index}>
              {item.startsWith('https://') && URL.canParse(item) ? (
                <a
                  href={item}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline"
                >
                  {t('Open link')} <bdi>{formatNumber.format(index + 1)}</bdi>
                </a>
              ) : (
                <bdi className="[overflow-wrap:anywhere]">{item}</bdi>
              )}
            </li>
          ))}
        </ul>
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
        {(data.length === 0 || hasColumns) && (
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
      {data.length > 0 && !hasColumns && (
        <p className="text-sm text-muted-foreground">
          {t('No columns to display.')}
        </p>
      )}
      {data.length > 0 && hasColumns && (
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
                {showActions && (
                  <th
                    scope="col"
                    className="sticky end-0 bg-card px-3 py-2 text-start font-medium"
                  >
                    {t('Actions')}
                  </th>
                )}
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
                  {showActions && (
                    <td className="sticky end-0 bg-card px-3 py-2">
                      <div className="flex min-w-max flex-wrap gap-2">
                        {operations.map((operation) => {
                          const value = readValue(row, operation.field)
                          const providerValue = readValue(row, 'providerId')
                          const providerId =
                            typeof providerValue === 'string'
                              ? providerValue
                              : undefined
                          if (
                            typeof value !== 'string' ||
                            !value.trim() ||
                            (operation.providerIds &&
                              (!providerId ||
                                !operation.providerIds.includes(providerId)))
                          )
                            return null
                          return (
                            <Button
                              key={operation.endpointId}
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                onOpen?.(operation, value, providerId)
                              }
                            >
                              {t(operation.label)}
                            </Button>
                          )
                        })}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pageCount > 1 && hasColumns && (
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
