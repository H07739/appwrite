import { expect, test } from 'bun:test'
import { validateFlightTestInput } from '@/components/pages/projects/$projectId/external-services/flight-test-input'

const today = '2026-12-18'
const outbound = { origin: 'BGW', destination: 'IST', date: '2026-12-19' }
const input = { tripType: 'one_way', segments: [outbound], adults: 1 }

test('rejects a mixed-script IATA code and accepts a corrected one-way itinerary', () => {
  expect(
    validateFlightTestInput(
      {
        ...input,
        segments: [{ ...outbound, origin: 'BGب' }],
      },
      today,
    ),
  ).toContain('three-letter English airport code')
  expect(validateFlightTestInput(input, today)).toBeUndefined()
})

test('validates return dates, ordered multi-city legs and passenger counts', () => {
  const roundTrip = { ...input, tripType: 'round_trip' }
  expect(validateFlightTestInput(roundTrip, today)).toContain('return date')
  expect(
    validateFlightTestInput({ ...roundTrip, returnDate: today }, today),
  ).toContain('return date')
  expect(
    validateFlightTestInput({ ...roundTrip, returnDate: '2026-12-20' }, today),
  ).toBeUndefined()
  expect(
    validateFlightTestInput({ ...input, tripType: 'multi_city' }, today),
  ).toContain('at least two')
  expect(validateFlightTestInput({ ...input, infants: 2 }, today)).toContain(
    'one lap infant per adult',
  )
  expect(
    validateFlightTestInput(
      {
        ...input,
        tripType: 'multi_city',
        segments: [
          outbound,
          { origin: 'SAW', destination: 'CDG', date: today },
        ],
      },
      today,
    ),
  ).toContain('date order')
})
