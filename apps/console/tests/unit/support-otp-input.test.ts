import { describe, expect, test } from 'bun:test'
import {
  normalizeOtpDigits,
  normalizeSupportPhone,
} from '../../src/components/pages/support/otp-input'

describe('call center phone sign-in inputs', () => {
  test('normalizes Iraqi local and international numbers', () => {
    for (const phone of [
      '٠٧٧٠ ٠٠٠ ٠٠٠٠',
      '۰۰۹۶۴ ۷۷۰ ۰۰۰ ۰۰۰۰',
      '+964 (770) 000-0000',
    ]) {
      expect(normalizeSupportPhone(phone)).toBe('+9647700000000')
    }
  })

  test('preserves international numbers outside Iraq', () => {
    expect(normalizeSupportPhone('+1 (202) 555-0183')).toBe('+12025550183')
  })

  test('normalizes mixed digits in a one-time code', () => {
    expect(normalizeOtpDigits('۰١2۳٤5')).toBe('012345')
  })
})
