export const configTypes = ['string', 'boolean', 'number', 'json'] as const
export type ConfigType = (typeof configTypes)[number]
type ConfigValueError = 'tooLarge' | 'boolean' | 'number' | 'json'
export const maxValueBytes = 4096

const keyPattern = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/
const numberPattern = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$/

export function validConfigKey(key: string) {
  return keyPattern.test(key)
}

export function initialConfigValue(type: ConfigType) {
  switch (type) {
    case 'boolean':
      return 'false'
    case 'number':
      return '0'
    case 'json':
      return '{}'
    default:
      return ''
  }
}

function validJsonNumbersAndDepth(value: unknown, depth = 0): boolean {
  if (typeof value === 'number') return Number.isFinite(value)
  if (value === null || typeof value !== 'object') return true
  return (
    depth < 31 &&
    Object.values(value).every((item) =>
      validJsonNumbersAndDepth(item, depth + 1),
    )
  )
}

export function validateConfigValue(
  type: ConfigType,
  value: string,
): ConfigValueError | undefined {
  if (new TextEncoder().encode(value).byteLength > maxValueBytes) {
    return 'tooLarge'
  }
  if (type === 'boolean' && value !== 'true' && value !== 'false') {
    return 'boolean'
  }
  if (
    type === 'number' &&
    (!numberPattern.test(value) || !Number.isFinite(Number(value)))
  ) {
    return 'number'
  }
  if (type === 'json') {
    try {
      if (!validJsonNumbersAndDepth(JSON.parse(value))) return 'json'
    } catch {
      return 'json'
    }
  }
  return undefined
}
