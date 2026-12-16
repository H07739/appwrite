import { expect, test } from 'bun:test'
import {
  fieldValue,
  initialValue,
} from '@/components/pages/projects/$projectId/external-services/ExternalServiceTestPanel'

test('enum choices preserve scalar values and reserve blank for omission', () => {
  const cases = [
    { type: 'string', default: '', enum: ['', 'other'] },
    { type: 'number', default: 0, enum: [10, 0] },
    { type: 'boolean', default: false, enum: [true, false] },
    { type: 'null', default: null, enum: [null] },
  ] as const
  for (const value of cases) {
    const field = { ...value, enum: [...value.enum] }
    expect(initialValue(field)).not.toBe('')
    expect(fieldValue(field, initialValue(field))).toBe(value.default)
    expect(() => fieldValue(field, '')).toThrow()
    expect(() => fieldValue(field, 'NaN')).toThrow()
  }
  expect(initialValue({ type: 'string', enum: ['first', 'second'] })).toBe('')
})

test('text, number and JSON defaults still use their existing input representation', () => {
  expect(initialValue({ type: 'string', default: 'Baghdad' })).toBe('Baghdad')
  expect(fieldValue({ type: 'number' }, '0')).toBe(0)
  expect(fieldValue({ type: 'object' }, '{"kind":"tour"}')).toEqual({
    kind: 'tour',
  })
})
