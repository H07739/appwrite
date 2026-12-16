export function normalizeOtpDigits(value: string): string {
  return value.replace(/[٠-٩۰-۹]/g, (digit) => {
    const code = digit.charCodeAt(0)
    return String(code - (code < 1776 ? 1632 : 1776))
  })
}

export function normalizeSupportPhone(value: string): string {
  const phone = normalizeOtpDigits(value)
    .trim()
    .replace(/[\s()-]/g, '')
  if (phone.startsWith('00')) return '+' + phone.slice(2)
  if (/^07\d{9}$/.test(phone)) return '+964' + phone.slice(1)
  return phone
}
