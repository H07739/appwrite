import { expect, test } from 'bun:test'
import {
  normalizeIataInput,
  validateFlightTestInput,
} from '@/components/pages/projects/$projectId/external-services/flight-test-input'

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

test('uppercases ASCII codes without converting pasted names into airport codes', () => {
  expect(normalizeIataInput('bgw')).toBe('BGW')
  for (const origin of ['Baghdad', 'ſaw']) {
    expect(
      validateFlightTestInput(
        {
          ...input,
          segments: [{ ...outbound, origin: normalizeIataInput(origin) }],
        },
        today,
      ),
    ).toContain('three-letter English airport code')
  }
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

test('rejects malformed calendar dates even if they sort after the departure', () => {
  for (const date of ['tomorrow', '2027-02-29', '2027-13-01']) {
    expect(
      validateFlightTestInput(
        { ...input, segments: [{ ...outbound, date }] },
        today,
      ),
    ).toContain('departure dates')
  }
  expect(
    validateFlightTestInput(
      { ...input, tripType: 'round_trip', returnDate: '2027-04-31' },
      today,
    ),
  ).toContain('return date')
  expect(
    validateFlightTestInput(
      { ...input, tripType: 'round_trip', returnDate: '2028-02-29' },
      today,
    ),
  ).toBeUndefined()
})

test('rejects missing or oversized route arrays and invalid passenger counts', () => {
  expect(validateFlightTestInput({ ...input, segments: [] }, today)).toContain(
    '{field}',
  )
  expect(
    validateFlightTestInput(
      { ...input, tripType: 'multi_city', segments: Array(7).fill(outbound) },
      today,
    ),
  ).toContain('{field}')
  for (const counts of [
    { adults: 0 },
    { infants: -1 },
    { children: 1.5 },
    { adults: 9, children: 1 },
  ]) {
    expect(validateFlightTestInput({ ...input, ...counts }, today)).toContain(
      'nine seats',
    )
  }
})
