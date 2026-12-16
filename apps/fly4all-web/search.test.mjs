import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeResult, SearchError, validateInput } from './search.mjs'

const today = new Date()
const checkIn = new Date(today.getTime() + 86400000).toISOString().slice(0, 10)
const checkOut = new Date(today.getTime() + 2 * 86400000).toISOString().slice(0, 10)
const input = { city: 'Baghdad', nationality: 'Iraq', checkIn, checkOut, adults: 2 }

test('validates dates, city and guest count', () => {
  const criteria = validateInput(input)
  assert.equal(criteria.adults, 2)
  assert.equal(criteria.from.toISOString().slice(0, 10), checkIn)
  for (const change of [{ city: '' }, { adults: 0 }, { checkOut: checkIn }, { checkIn: '2026-02-31' }]) {
    assert.throws(() => validateInput({ ...input, ...change }), SearchError)
  }
})

test('keeps search completeness and extracts only hotel names and rate fields', () => {
  const result = normalizeResult({
    isComplete: false,
    hotels: [{
      id: 'hotel-1',
      hotelName: 'Example hotel',
      city: 'Baghdad',
      cheapestPrice: 200,
      cheapestNightlyPrice: 100,
      currency: { code: 'USD' },
      description: 'Unneeded upstream input',
    }],
  }, validateInput(input))
  assert.deepEqual(result, {
    complete: false,
    data: [{
      id: 'hotel-1',
      name: 'Example hotel',
      city: 'Baghdad',
      checkIn,
      checkOut,
      price: 200,
      nightlyPrice: 100,
      currency: 'USD',
      source: 'fly4all',
    }],
  })
})

test('rejects malformed rates instead of returning an unpriced hotel', () => {
  assert.throws(() => normalizeResult({
    isComplete: true,
    hotels: [{ id: 'hotel-1', hotelName: 'Example hotel', currency: { code: 'USD' } }],
  }, validateInput(input)), SearchError)
})
