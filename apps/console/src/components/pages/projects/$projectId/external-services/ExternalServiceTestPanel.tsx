import { useId, useState } from 'react'
import { FlaskConical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import { AirportTestPicker, type LookupAirport } from './AirportTestPicker'
import { ExternalServiceTestResult } from './ExternalServiceTestResult'
import type {
  ResultOperation,
  ResultSchema,
  TestResponse,
} from './ExternalServiceTestResult'
import type { TestStreamProgress } from './external-service-stream'

import {
  normalizeIataInput,
  validateFlightTestInput,
} from './flight-test-input'

type FieldSchema = {
  type:
    | 'string'
    | 'integer'
    | 'number'
    | 'boolean'
    | 'array'
    | 'object'
    | 'null'
  title?: string
  description?: string
  default?: unknown
  enum?: (string | number | boolean | null)[]
  format?: 'date'
  items?: FieldSchema
  properties?: Record<string, FieldSchema>
  required?: string[]
  minLength?: number
  maxLength?: number
  minimum?: number
  maximum?: number
}

export type InputSchema = {
  type: 'object'
  properties?: Record<string, FieldSchema>
  required?: string[]
}

export function parseObject(text: string): object {
  const value: unknown = JSON.parse(text)
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error()
  }
  return value
}

export function initialValue(field: FieldSchema): string {
  if (field.default === undefined) return ''
  if (field.enum?.length) {
    const index = field.enum.findIndex((option) => option === field.default)
    return index < 0 ? '' : String(index)
  }
  return typeof field.default === 'string'
    ? field.default
    : JSON.stringify(field.default)
}

export function fieldValue(field: FieldSchema, value: string): unknown {
  if (field.enum?.length) {
    const index = Number(value)
    if (
      String(index) !== value ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= field.enum.length
    ) {
      throw new Error()
    }
    return field.enum[index]
  }

  switch (field.type) {
    case 'string':
      return value
    case 'integer':
    case 'number': {
      const number = Number(value)
      if (
        !Number.isFinite(number) ||
        (field.type === 'integer' && !Number.isSafeInteger(number))
      )
        throw new Error()
      return number
    }
    case 'boolean':
      return value === 'true'
    case 'null':
      return null
    case 'object':
      return parseObject(value)
    case 'array': {
      const array: unknown = JSON.parse(value)
      if (!Array.isArray(array)) throw new Error()
      return array
    }
  }
}

const flightOptionLabels: Record<string, string> = {
  one_way: 'One-way',
  round_trip: 'Round trip',
  multi_city: 'Multi-city',
  economy: 'Economy',
  premium_economy: 'Premium economy',
  business: 'Business class',
  first: 'First class',
}

function TestObjectArray({
  item,
  value,
  required,
  onChange,
  routeLimit,
  lookupAirport,
}: {
  item: FieldSchema
  value: string
  required: boolean
  routeLimit?: number
  lookupAirport?: LookupAirport
  onChange: (value: string) => void
}) {
  const t = useT()
  const rows = value
    ? (JSON.parse(value) as Record<string, unknown>[])
    : required
      ? [{}]
      : []
  const visibleRows = routeLimit === 1 ? rows.slice(0, 1) : rows
  const fields = Object.entries(item.properties ?? {})

  function setRows(next: Record<string, unknown>[]) {
    onChange(next.length ? JSON.stringify(next) : '')
  }

  return (
    <div className="space-y-3">
      {visibleRows.map((row, index) => (
        <fieldset
          key={index}
          className="grid min-w-0 gap-3 rounded-lg border border-border p-3"
        >
          <legend className="px-1 text-sm font-medium">
            {t(routeLimit === undefined ? 'Item' : 'Flight segment')}{' '}
            {index + 1}
          </legend>
          {fields.map(([name, field]) => {
            const fieldRequired = item.required?.includes(name) ?? false
            return (
              <TestField
                key={name}
                name={name}
                airportField={
                  routeLimit !== undefined &&
                  (name === 'origin' || name === 'destination')
                    ? name
                    : undefined
                }
                lookupAirport={lookupAirport}
                field={field}
                required={fieldRequired}
                value={
                  Object.hasOwn(row, name)
                    ? initialValue({ ...field, default: row[name] })
                    : initialValue(field)
                }
                onChange={(raw) => {
                  const updated = { ...row }
                  if (!raw && !fieldRequired) {
                    delete updated[name]
                  } else {
                    try {
                      updated[name] = fieldValue(field, raw)
                    } catch {
                      updated[name] = raw
                    }
                  }
                  setRows(
                    rows.map((entry, rowIndex) =>
                      rowIndex === index ? updated : entry,
                    ),
                  )
                }}
              />
            )
          })}
          {(visibleRows.length > 1 || !required) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start"
              onClick={() =>
                setRows(rows.filter((_, rowIndex) => rowIndex !== index))
              }
            >
              {t('Remove item')}
            </Button>
          )}
        </fieldset>
      ))}
      {(routeLimit === undefined || rows.length < routeLimit) && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setRows([...rows, {}])}
        >
          {t(routeLimit === undefined ? 'Add item' : 'Add flight segment')}
        </Button>
      )}
    </div>
  )
}

function TestField({
  field,
  name,
  required,
  value,
  onChange,
  airportField,
  routeLimit,
  lookupAirport,
}: {
  field: FieldSchema
  name: string
  required: boolean
  airportField?: 'origin' | 'destination'
  routeLimit?: number
  lookupAirport?: LookupAirport
  value: string
  onChange: (value: string) => void
}) {
  const t = useT()
  const id = useId()
  const airportCode = airportField !== undefined
  const descriptionId = field.description ? id + '-description' : undefined
  const props = {
    id,
    required,
    'aria-describedby': descriptionId,
  }

  return (
    <div className="space-y-1.5">
      {field.type === 'array' &&
      field.items?.type === 'object' &&
      field.items.properties ? (
        <p className="text-sm font-medium">
          {field.title ? t(field.title) : name}
        </p>
      ) : (
        <Label htmlFor={id}>{field.title ? t(field.title) : name}</Label>
      )}
      {field.enum?.length ? (
        <select
          {...props}
          dir="auto"
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-ring"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">
            {required ? t('Select a value') : t('Omit field')}
          </option>
          {field.enum.map((option, index) => (
            <option key={index} value={String(index)}>
              {option === ''
                ? t('Empty string')
                : typeof option === 'string' &&
                    Object.hasOwn(flightOptionLabels, option)
                  ? t(flightOptionLabels[option]!)
                  : String(option)}
            </option>
          ))}
        </select>
      ) : field.type === 'boolean' || field.type === 'null' ? (
        <select
          {...props}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-ring"
          value={field.type === 'null' && required ? 'null' : value}
          onChange={(event) => onChange(event.target.value)}
        >
          {!(field.type === 'null' && required) && (
            <option value="">
              {required ? t('Select a value') : t('Omit field')}
            </option>
          )}
          {field.type === 'boolean' ? (
            <>
              <option value="true">{t('Yes')}</option>
              <option value="false">{t('No')}</option>
            </>
          ) : (
            <option value="null">null</option>
          )}
        </select>
      ) : field.type === 'array' &&
        field.items?.type === 'object' &&
        field.items.properties ? (
        <TestObjectArray
          item={field.items}
          required={required}
          value={value}
          onChange={onChange}
          routeLimit={routeLimit}
          lookupAirport={lookupAirport}
        />
      ) : field.type === 'object' || field.type === 'array' ? (
        <Textarea
          {...props}
          dir="ltr"
          rows={3}
          className="font-mono"
          spellCheck={false}
          placeholder={field.type === 'object' ? '{}' : '[]'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : field.type === 'integer' || field.type === 'number' ? (
        <Input
          {...props}
          dir="ltr"
          type="number"
          step={field.type === 'integer' ? 1 : 'any'}
          min={field.minimum}
          max={field.maximum}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Input
          {...props}
          dir={field.format === 'date' || airportCode ? 'ltr' : 'auto'}
          type={field.format === 'date' ? 'date' : 'text'}
          minLength={field.minLength}
          maxLength={airportCode ? undefined : field.maxLength}
          value={value}
          autoCapitalize={airportCode ? 'characters' : undefined}
          spellCheck={airportCode ? false : undefined}
          onChange={(event) =>
            onChange(
              airportCode
                ? normalizeIataInput(event.target.value)
                : event.target.value,
            )
          }
        />
      )}
      {airportField && lookupAirport && (
        <AirportTestPicker
          field={airportField}
          lookup={lookupAirport}
          onSelect={onChange}
        />
      )}
      {field.description && (
        <p id={descriptionId} className="text-xs text-muted-foreground">
          {t(field.description)}
        </p>
      )}
    </div>
  )
}

export function ExternalServiceTestPanel({
  schema,
  flightSearch = false,
  lookupAirport,
  resultSchema,
  disabled,
  testing,
  error,
  result,
  progress,
  operations,
  onOpen,
  onTest,
}: {
  schema?: InputSchema | null
  flightSearch?: boolean
  lookupAirport?: LookupAirport
  resultSchema: ResultSchema
  disabled: boolean
  testing: boolean
  error: Error | null
  result?: TestResponse
  progress?: TestStreamProgress
  operations?: ResultOperation[]
  onOpen?: (
    operation: ResultOperation,
    value: string,
    providerId?: string,
  ) => void
  onTest: (input: object) => void
}) {
  const t = useT()
  const fields = Object.entries(schema?.properties ?? {})
  const [values, setValues] = useState(
    () => new Map(fields.map(([key, field]) => [key, initialValue(field)])),
  )
  const [raw, setRaw] = useState('{}')
  const [validationError, setValidationError] = useState('')
  const rawId = useId()

  const tripTypes = flightSearch
    ? schema?.properties?.tripType?.enum
    : undefined
  const tripType = tripTypes?.[Number(values.get('tripType') ?? '0')]
  const routeLimit = tripTypes ? (tripType === 'multi_city' ? 6 : 1) : undefined
  const visibleFields =
    tripTypes && tripType !== 'round_trip'
      ? fields.filter(([name]) => name !== 'returnDate')
      : fields

  function runTest() {
    setValidationError('')
    if (!schema) {
      try {
        onTest(parseObject(raw))
      } catch {
        setValidationError(t('Enter a valid JSON object for the test input.'))
      }
      return
    }

    const entries: [string, unknown][] = []
    for (const [name, field] of visibleFields) {
      const value = values.get(name) ?? ''
      if (
        value === '' &&
        !schema.required?.includes(name) &&
        !(tripType === 'round_trip' && name === 'returnDate')
      )
        continue
      try {
        const parsed = fieldValue(field, value)
        entries.push([
          name,
          name === 'segments' && routeLimit === 1 && Array.isArray(parsed)
            ? parsed.slice(0, 1)
            : parsed,
        ])
      } catch {
        setValidationError(
          t('Check the value for {field}.').replace(
            '{field}',
            field.title ? t(field.title) : name,
          ),
        )
        return
      }
    }
    const input = Object.fromEntries(entries)
    const issue = tripTypes ? validateFlightTestInput(input) : undefined
    if (issue) {
      const segmentTitle = schema.properties?.segments?.title
      setValidationError(
        t(issue).replace(
          '{field}',
          segmentTitle ? t(segmentTitle) : 'segments',
        ),
      )
      return
    }
    onTest(input)
  }

  return (
    <section className="space-y-4 rounded-xl border border-border bg-muted/25 p-4 sm:p-5">
      <h2 className="text-base font-semibold">{t('Test external service')}</h2>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (!disabled) runTest()
        }}
      >
        <fieldset disabled={testing} className="min-w-0">
          {schema ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {visibleFields.map(([name, field]) => (
                <div
                  key={name}
                  className={
                    field.type === 'array' && field.items?.type === 'object'
                      ? 'sm:col-span-2 xl:col-span-3'
                      : undefined
                  }
                >
                  <TestField
                    key={name}
                    name={name}
                    field={field}
                    required={
                      (schema.required?.includes(name) ?? false) ||
                      (tripType === 'round_trip' && name === 'returnDate')
                    }
                    routeLimit={name === 'segments' ? routeLimit : undefined}
                    lookupAirport={
                      name === 'segments' ? lookupAirport : undefined
                    }
                    value={values.get(name) ?? ''}
                    onChange={(value) => {
                      setValidationError('')
                      setValues((previous) =>
                        new Map(previous).set(name, value),
                      )
                    }}
                  />
                </div>
              ))}
            </div>
          ) : (
            <details className="space-y-2 rounded-md border border-border px-3 py-2">
              <summary className="cursor-pointer text-sm font-medium">
                {t('Request data (optional)')}
              </summary>
              <Label htmlFor={rawId} className="sr-only">
                {t('Test request input')}
              </Label>
              <Textarea
                id={rawId}
                dir="ltr"
                rows={4}
                className="font-mono text-xs"
                spellCheck={false}
                value={raw}
                onChange={(event) => setRaw(event.target.value)}
              />
            </details>
          )}
        </fieldset>
        <Button type="submit" disabled={disabled}>
          <FlaskConical aria-hidden className="size-4" />
          {testing ? t('Running test…') : t('Run test')}
        </Button>
      </form>
      {(validationError || error) && (
        <p role="alert" className="text-sm text-destructive">
          {validationError ||
            getErrorMessage(error, t('The test request failed.'))}
        </p>
      )}
      {progress && testing && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('{finished} of {total} providers finished')
            .replace('{finished}', String(progress.finished))
            .replace('{total}', String(progress.total))}
          {progress.failed > 0 && (
            <>
              {' · '}
              {t('Failed calls')} <bdi>{progress.failed}</bdi>
            </>
          )}
          {progress.filtered && (
            <> {t('Results will appear after filtering.')}</>
          )}
        </p>
      )}
      {result?.status === 'failed' && (
        <p role="alert" className="text-sm text-destructive">
          {t('No usable results were returned.')}
        </p>
      )}
      {result?.status === 'partial' && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('Partial results. {count} providers failed.').replace(
            '{count}',
            String(result.failedProviders),
          )}
        </p>
      )}
      {result ? (
        <ExternalServiceTestResult
          result={result}
          schema={resultSchema}
          operations={operations}
          onOpen={onOpen}
        />
      ) : progress && progress.data.length > 0 ? (
        <ExternalServiceTestResult
          result={{ data: progress.data }}
          schema={resultSchema}
          operations={operations}
          onOpen={onOpen}
        />
      ) : null}
    </section>
  )
}
