import { useId, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useT } from '@/lib/i18n/translate'
import type { TestResponse } from './ExternalServiceTestResult'

export type LookupAirport = (query: string) => Promise<TestResponse>

function hasStringField(field: unknown) {
  return (
    typeof field === 'object' &&
    field !== null &&
    'type' in field &&
    field.type === 'string'
  )
}

export function findAirportLookupOperation<
  Operation extends {
    name: string
    inputSchema: { properties?: Record<string, unknown>; required?: string[] }
    resultSchema: { properties?: Record<string, unknown> }
  },
>(operations: Operation[]): Operation | undefined {
  return operations.find(
    ({ name, inputSchema, resultSchema }) =>
      name === 'search-airports' &&
      hasStringField(inputSchema.properties?.query) &&
      (inputSchema.required ?? []).every((key) => key === 'query') &&
      hasStringField(resultSchema.properties?.iataCode),
  )
}

type AirportRow = { code: string; name: string; place: string }
function readAirports(rows: TestResponse['data']): AirportRow[] {
  const airports = new Map<string, AirportRow>()
  for (const { iataCode, name, city, country } of rows) {
    if (
      typeof iataCode !== 'string' ||
      !/^[A-Z]{3}$/.test(iataCode) ||
      airports.has(iataCode)
    ) {
      continue
    }
    airports.set(iataCode, {
      code: iataCode,
      name: typeof name === 'string' ? name : '',
      place: [city, country]
        .filter(
          (part): part is string => typeof part === 'string' && Boolean(part),
        )
        .join(', '),
    })
  }
  return [...airports.values()]
}

export function AirportTestPicker({
  field,
  lookup,
  onSelect,
}: {
  field: 'origin' | 'destination'
  lookup: LookupAirport
  onSelect: (code: string) => void
}) {
  const t = useT()
  const queryId = useId()
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<AirportRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [pending, setPending] = useState(false)
  const request = useRef(0)
  const title = t(
    field === 'origin' ? 'Find departure airport' : 'Find arrival airport',
  )

  function changeOpen(next: boolean) {
    if (!next) {
      request.current++
      setPending(false)
      setResults(null)
      setFailed(false)
    }
    setOpen(next)
  }

  async function search(input: HTMLInputElement) {
    const text = input.value.trim()
    if (pending) return
    if (text.length < 2 || text.length > 80) {
      input.setCustomValidity(t('Enter 2 to 80 characters to find an airport.'))
      input.reportValidity()
      return
    }
    const id = ++request.current
    setPending(true)
    setFailed(false)
    setResults(null)
    try {
      const response = await lookup(text)
      if (request.current === id) setResults(readAirports(response.data))
    } catch {
      if (request.current === id) setFailed(true)
    } finally {
      if (request.current === id) setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline">
          {title}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {t('Search this Test provider by city or airport code.')}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            const input = event.currentTarget.elements.namedItem('query')
            if (input instanceof HTMLInputElement) void search(input)
          }}
        >
          <Label htmlFor={queryId}>{t('City or airport code')}</Label>
          <div className="flex gap-2">
            <Input
              id={queryId}
              name="query"
              autoComplete="off"
              dir="auto"
              required
              minLength={2}
              maxLength={80}
              readOnly={pending}
              onInput={(event) => {
                event.currentTarget.setCustomValidity('')
                setFailed(false)
                setResults(null)
              }}
            />
            <Button type="submit" disabled={pending}>
              {t('Search airports')}
            </Button>
          </div>
        </form>
        <p role="status" className="text-sm text-muted-foreground empty:hidden">
          {pending && t('Searching for airports…')}
          {results &&
            t(
              results.length
                ? 'Choose an airport from the results.'
                : 'No airports found.',
            )}
        </p>
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            {t('Could not search the Test airport provider.')}
          </p>
        )}
        {Boolean(results?.length) && (
          <ul className="max-h-56 space-y-2 overflow-y-auto">
            {results?.map(({ code, name, place }) => (
              <li key={code}>
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto w-full justify-start whitespace-normal text-start"
                  onClick={() => {
                    onSelect(code)
                    changeOpen(false)
                  }}
                >
                  <bdi className="font-mono">{code}</bdi>
                  <bdi>{[name, place].filter(Boolean).join(' · ')}</bdi>
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
