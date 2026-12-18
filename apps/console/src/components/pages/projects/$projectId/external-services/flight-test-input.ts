const iata = /^[A-Z]{3}$/

export function validateFlightTestInput(
  input: Record<string, unknown>,
  today = new Date().toISOString().slice(0, 10),
): string | undefined {
  const { tripType, segments, returnDate, adults, children, infants } = input
  if (
    typeof adults === 'number' &&
    ((typeof infants === 'number' && infants > adults) ||
      adults + (typeof children === 'number' ? children : 0) > 9)
  ) {
    return 'Use up to nine seats and at most one lap infant per adult.'
  }

  if (
    tripType === 'multi_city' &&
    (!Array.isArray(segments) || segments.length < 2)
  ) {
    return 'Add at least two segments for a multi-city trip.'
  }

  let lastDeparture = today
  for (const segment of Array.isArray(segments) ? segments : []) {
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
    if (typeof segment.date !== 'string' || segment.date < lastDeparture) {
      return 'Use departure dates from today onward and place segments in date order.'
    }
    lastDeparture = segment.date
  }

  if (
    tripType === 'round_trip' &&
    (typeof returnDate !== 'string' ||
      !returnDate ||
      returnDate < lastDeparture)
  ) {
    return 'Choose a return date on or after the departure date.'
  }
}
