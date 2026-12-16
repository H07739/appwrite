import assert from 'node:assert/strict'
import test from 'node:test'
import { makeDetailsRef, normalizeDetails, readDetailsRef } from './details.mjs'

const searchId = 'c9055ccd-2ee3-4f84-a942-7c06513aa6d7'
const hotelId = 'b725ad7e-81c8-467e-b745-4abde5dadc98'
const testKey = 'selection-test-key'

test('a hotel reference binds the search and hotel for a limited time', () => {
  const reference = makeDetailsRef(searchId, hotelId, testKey, 1000)
  assert.deepEqual(readDetailsRef(reference, testKey, 1001), { searchId, hotelId, expires: 901000 })
  assert.throws(() => readDetailsRef(reference, testKey, 901000), { type: 'hotel_reference_expired' })
  assert.throws(() => readDetailsRef(reference, 'different-test-key', 1001), { type: 'invalid_hotel_reference' })
  assert.throws(() => readDetailsRef('A' + reference, testKey, 1001), { type: 'invalid_hotel_reference' })
  assert.equal(makeDetailsRef(searchId, 'unexpected-path', testKey), null)
})

test('hotel details and room offers use their public result fields', () => {
  const result = normalizeDetails({
    hotelId,
    hotelName: ' Sample Hotel ',
    description: '<p>City hotel</p>',
    images: [{ url: 'https://example.com/hotel.jpg' }, { url: 'javascript:bad()' }],
    hotelFacilities: ['Wi-Fi', { name: 'Wi-Fi' }, { name: 'Pool' }],
    providerData: { checkInTime: '15:00' },
    rooms: [{
      roomTypeName: 'Twin room', available: true, boardType: 'Breakfast', isRefundable: false,
      cancellationPolicy: '<strong>No refunds</strong>', checkoutToken: 'private-provider-value',
      pricing: { totalFare: 180, nightlyFare: 90, currency: { code: 'USD' } },
    }],
  }, hotelId)
  assert.deepEqual(result, {
    data: [{
      id: hotelId, name: 'Sample Hotel', source: 'fly4all', photos: ['https://example.com/hotel.jpg'],
      amenities: ['Wi-Fi', 'Pool'], roomCount: 1, description: 'City hotel', checkInTime: '15:00',
    }],
    rooms: [{
      name: 'Twin room', available: true, price: 180, nightlyPrice: 90, currency: 'USD',
      board: 'Breakfast', refundable: false, cancellation: 'No refunds', hotelId, source: 'fly4all',
    }],
  })
  assert.throws(() => normalizeDetails({ hotelId: searchId, hotelName: 'Another Hotel', rooms: [] }, hotelId),
    { type: 'fly4all_details_invalid' })
})
