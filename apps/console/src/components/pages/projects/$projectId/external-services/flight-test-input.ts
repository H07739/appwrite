const iata = /^[A-Z]{3}$/

export function normalizeIataInput(value: string): string {
  return value.replace(/[a-z]/g, (letter) => letter.toUpperCase())
}

function isCalendarDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  )
}

export function validateFlightTestInput(
  input: Record<string, unknown>,
  today = new Date().toISOString().slice(0, 10),
): string | undefined {
  const {
    tripType,
    segments,
    returnDate,
    adults,
    children = 0,
    infants = 0,
  } = input
  if (
    typeof adults !== 'number' ||
    typeof children !== 'number' ||
    typeof infants !== 'number' ||
    ![adults, children, infants].every(Number.isSafeInteger) ||
    adults < 1 ||
    children < 0 ||
    infants < 0 ||
    infants > adults ||
    adults + children > 9
  ) {
    return 'Use up to nine seats and at most one lap infant per adult.'
  }

  if (
    tripType === 'multi_city' &&
    (!Array.isArray(segments) || segments.length < 2)
  ) {
    return 'Add at least two segments for a multi-city trip.'
  }
  if (
    !Array.isArray(segments) ||
    (tripType === 'multi_city' ? segments.length > 6 : segments.length !== 1)
  ) {
    return 'Check the value for {field}.'
  }

  let lastDeparture = today
  for (const segment of segments) {
    if (
      !segment ||
      typeof segment.origin !== 'string' ||
      typeof segment.destination !== 'string' ||
      !iata.test(segment.origin) ||
      !iata.test(segment.destination)
    ) {
      return 'Enter a three-letter English airport code, such as BGW or IST.'
    }
    if (segment.origin === segment.destination) {
      return 'Choose different departure and arrival airports.'
    }
    if (!isCalendarDate(segment.date) || segment.date < lastDeparture) {
      return 'Use departure dates from today onward and place segments in date order.'
    }
    lastDeparture = segment.date
  }

  if (
    tripType === 'round_trip' &&
    (!isCalendarDate(returnDate) || returnDate < lastDeparture)
  ) {
    return 'Choose a return date on or after the departure date.'
  }
}
