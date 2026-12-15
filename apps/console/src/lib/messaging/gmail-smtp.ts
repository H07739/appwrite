export const GMAIL_SMTP_HOST = 'smtp.gmail.com'
export const GOOGLE_APP_PASSWORDS_URL =
  'https://myaccount.google.com/apppasswords'

export function normalizeGmailAppPassword(password: string): string {
  return password.replace(/\s/g, '')
}

export function isGmailAppPassword(password: string): boolean {
  return /^[a-z0-9]{16}$/i.test(password)
}
