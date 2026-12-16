import { useI18n } from '@/lib/i18n'
import { useT } from '@/lib/i18n/translate'

type HotelResult = {
  id: string
  name: string
  city: string
  price: number
  nightlyPrice: number
  currency: string
  searchComplete?: boolean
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

export function ExternalServiceTestResult({
  result,
}: {
  result: { data: object[] }
}) {
  const t = useT()
  const { language } = useI18n()
  const { data } = result

  if (data.length === 0 || !data.every(isHotel)) {
    return (
      <pre
        role="status"
        dir="ltr"
        className="max-h-96 overflow-auto rounded-md bg-muted p-3 text-xs"
      >
        {JSON.stringify(result, null, 2)}
      </pre>
    )
  }

  const hotels = data
  const partiallyLoaded = hotels.some((hotel) => hotel.searchComplete === false)
  const formatPrice = (amount: number, currency: string) =>
    new Intl.NumberFormat(language, {
      style: 'currency',
      currency,
      maximumFractionDigits: 3,
    }).format(amount)

  return (
    <div
      className="space-y-3"
      role="region"
      aria-label={t('Hotel search results')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t('Hotel search results')}</h3>
        <span className="text-sm text-muted-foreground" role="status">
          {t('Hotels found')}{' '}
          {new Intl.NumberFormat(language).format(hotels.length)}
        </span>
      </div>
      {partiallyLoaded && (
        <p className="text-sm text-muted-foreground">
          {t('The provider returned partial results.')}
        </p>
      )}
      <div className="max-h-[30rem] overflow-auto rounded-lg border border-border bg-card">
        <table className="w-full min-w-[26rem] text-sm">
          <thead className="sticky top-0 bg-card text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 text-start font-medium">
                {t('Hotel name')}
              </th>
              <th scope="col" className="px-3 py-2 text-start font-medium">
                {t('Nightly price')}
              </th>
              <th scope="col" className="px-3 py-2 text-start font-medium">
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
                  <div className="text-xs text-muted-foreground" dir="auto">
                    {hotel.city}
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  <bdi>{formatPrice(hotel.nightlyPrice, hotel.currency)}</bdi>
                </td>
                <td className="whitespace-nowrap px-3 py-2 font-medium">
                  <bdi>{formatPrice(hotel.price, hotel.currency)}</bdi>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
