import {
  isConsoleAreaPath,
  isConsoleAuthPath,
} from '@/lib/marketing/marketing-route-shell'

function normalizePath(pathname: string | null | undefined): string {
  return (pathname ?? '/').replace(/\/+$/, '') || '/'
}

export function isPublicSupportPath(pathname: string): boolean {
  return /^\/support(?:-agent)?\/[a-zA-Z0-9][a-zA-Z0-9_.-]{0,35}\/?$/.test(pathname)
}

export function isPublicChatPath(pathname: string): boolean {
  return /^\/chat\/(?!console\/?$)[a-zA-Z0-9][a-zA-Z0-9_.-]{0,35}\/?$/i.test(pathname)
}

/**
 * Routes a self-hosted console may render. Everything else (marketing, docs,
 * blog, changelog) belongs on appwrite.io.
 * `/` stays open so it can hop guests to sign-in and signed-in users into
 * the console without a redirect loop.
 */
export function isSelfHostedAllowedPath(
  pathname: string | null | undefined,
): boolean {
  const path = normalizePath(pathname)
  if (path === '/') return true
  if (isConsoleAuthPath(path)) return true
  if (isConsoleAreaPath(path)) return true
  if (isPublicSupportPath(path) || isPublicChatPath(path)) return true
  if (path === '/debug' || path.startsWith('/debug/')) return true
  if (path === '/reset') return true
  // Public embed player. Signed-in visitors must stay here; bouncing them to
  // sign-in sends them straight back into the console.
  if (path === '/player' || path.startsWith('/player/')) return true
  return false
}
