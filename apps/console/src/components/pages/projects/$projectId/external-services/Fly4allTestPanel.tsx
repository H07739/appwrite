import { useState } from 'react'
import { Building2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useI18n } from '@/lib/i18n'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'

type HotelSearchInput = {
  city: string
  nationality: string
  checkIn: string
  checkOut: string
  adults: number
}

type HotelResult = {
  id: string
  name: string
  city: string
  price: number
  nightlyPrice: number
  currency: string
  searchComplete?: boolean
}

function dateInBaghdad() {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Baghdad',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const part = (type: string) =>
    parts.find((value) => value.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

function nextDate(value: string) {
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime())) return ''
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

function isHotel(item: object): item is HotelResult {
  if (item === null) return false
  const hotel = item as Partial<HotelResult>
  return (
    typeof hotel.id === 'string' &&
    typeof hotel.name === 'string' &&
    typeof hotel.city === 'string' &&
    typeof hotel.price === 'number' &&
    Number.isFinite(hotel.price) &&
    typeof hotel.nightlyPrice === 'number' &&
    Number.isFinite(hotel.nightlyPrice) &&
    typeof hotel.currency === 'string' &&
    /^[A-Z]{3}$/.test(hotel.currency)
  )
}

export function Fly4allTestPanel({
  disabled,
  testing,
  result,
  error,
  onSearch,
}: {
  disabled: boolean
  testing: boolean
  result?: { data: object[] }
  error: Error | null
  onSearch: (input: HotelSearchInput) => void
}) {
  const t = useT()
  const { language } = useI18n()
  const today = dateInBaghdad()
  const [input, setInput] = useState<HotelSearchInput>(() => {
    const checkIn = nextDate(today)
    return {
      city: 'Baghdad',
      nationality: 'Iraq',
      checkIn,
      checkOut: nextDate(checkIn),
      adults: 2,
    }
  })
  const [validationError, setValidationError] = useState('')
  const hotels = result?.data.every(isHotel) ? result.data : undefined
  const partiallyLoaded = hotels?.some(
    (hotel) => hotel.searchComplete === false,
  )
  const formatPrice = (amount: number, currency: string) =>
    new Intl.NumberFormat(language, {
      style: 'currency',
      currency,
      maximumFractionDigits: 3,
    }).format(amount)

  return (
    <section className="space-y-5 rounded-xl border border-border bg-muted/25 p-4 sm:p-5">
      <header className="flex items-start gap-3">
        <div className="rounded-lg border border-border bg-background p-2">
          <Building2 aria-hidden className="size-5 text-primary" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-semibold">
            {t('Test Fly4all hotel search')}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t(
              'Use English names for the city and nationality. The search is for one room.',
            )}
          </p>
        </div>
      </header>

      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (disabled || testing) return
          const city = input.city.trim()
          const nationality = input.nationality.trim()
          if (city.length < 2 || nationality.length < 2) {
            setValidationError(t('Enter a city and a nationality.'))
            return
          }
          setValidationError('')
          onSearch({ ...input, city, nationality })
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="fly4all-test-city">{t('Destination city')}</Label>
            <Input
              id="fly4all-test-city"
              dir="auto"
              required
              minLength={2}
              maxLength={80}
              disabled={testing}
              value={input.city}
              onChange={(event) =>
                setInput({ ...input, city: event.target.value })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fly4all-test-nationality">
              {t('Guest nationality')}
            </Label>
            <Input
              id="fly4all-test-nationality"
              dir="auto"
              required
              minLength={2}
              maxLength={60}
              disabled={testing}
              value={input.nationality}
              onChange={(event) =>
                setInput({ ...input, nationality: event.target.value })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fly4all-test-adults">{t('Number of adults')}</Label>
            <Input
              id="fly4all-test-adults"
              dir="ltr"
              type="number"
              required
              min={1}
              max={6}
              step={1}
              disabled={testing}
              value={Number.isNaN(input.adults) ? '' : input.adults}
              onChange={(event) =>
                setInput({ ...input, adults: event.target.valueAsNumber })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fly4all-test-check-in">{t('Check-in date')}</Label>
            <Input
              id="fly4all-test-check-in"
              dir="ltr"
              type="date"
              required
              min={today}
              disabled={testing}
              value={input.checkIn}
              onChange={(event) => {
                const checkIn = event.target.value
                const checkOut =
                  checkIn && input.checkOut <= checkIn
                    ? nextDate(checkIn)
                    : input.checkOut
                setInput({ ...input, checkIn, checkOut })
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fly4all-test-check-out">
              {t('Check-out date')}
            </Label>
            <Input
              id="fly4all-test-check-out"
              dir="ltr"
              type="date"
              required
              min={nextDate(input.checkIn)}
              disabled={testing}
              value={input.checkOut}
              onChange={(event) =>
                setInput({ ...input, checkOut: event.target.value })
              }
            />
          </div>
        </div>
        <Button type="submit" disabled={disabled || testing}>
          <Search aria-hidden className="size-4" />
          {testing ? t('Searching hotels…') : t('Search hotels')}
        </Button>
        {disabled && !testing && (
          <p className="text-xs text-muted-foreground">
            {t('Save endpoint changes before testing.')}
          </p>
        )}
      </form>

      {(validationError || error) && (
        <p className="text-sm text-destructive" role="alert">
          {validationError ||
            getErrorMessage(error, t('The hotel search failed.'))}
        </p>
      )}

      {result && (
        <div
          className="space-y-3"
          role="region"
          aria-label={t('Hotel search results')}
          aria-busy={testing}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              {t('Hotel search results')}
            </h3>
            <span className="text-sm text-muted-foreground" role="status">
              {t('Hotels found')}{' '}
              {new Intl.NumberFormat(language).format(result.data.length)}
            </span>
          </div>
          {partiallyLoaded && (
            <p className="text-sm text-muted-foreground">
              {t(
                'Fly4all returned partial results. More hotels may be available.',
              )}
            </p>
          )}
          {hotels && hotels.length > 0 && (
            <div className="max-h-[30rem] overflow-auto rounded-lg border border-border bg-card">
              <table className="w-full min-w-[26rem] text-sm">
                <thead className="sticky top-0 bg-card text-muted-foreground">
                  <tr>
                    <th
                      scope="col"
                      className="px-3 py-2 text-start font-medium"
                    >
                      {t('Hotel name')}
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-start font-medium"
                    >
                      {t('Nightly price')}
                    </th>
                    <th
                      scope="col"
                      className="px-3 py-2 text-start font-medium"
                    >
                      {t('Stay total')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {hotels.map((hotel, index) => (
                    <tr
                      key={`${hotel.id}-${index}`}
                      className="border-t border-border"
                    >
                      <td className="px-3 py-2">
                        <div className="font-medium" dir="auto">
                          {hotel.name}
                        </div>
                        <div
                          className="text-xs text-muted-foreground"
                          dir="auto"
                        >
                          {hotel.city}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <bdi>
                          {formatPrice(hotel.nightlyPrice, hotel.currency)}
                        </bdi>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-medium">
                        <bdi>{formatPrice(hotel.price, hotel.currency)}</bdi>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {result.data.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {t('No hotels were found for this search.')}
            </p>
          )}
          <details open={!hotels || undefined}>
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
      )}
    </section>
  )
}
