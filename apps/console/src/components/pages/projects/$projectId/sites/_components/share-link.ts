import { domainUrl, isLocalDomain } from '@/lib/domains/url'

type Campaign = {
  source?: string
  medium?: string
  campaign?: string
}

// Only the public hostname is accepted. In particular, never use a Zero owner URL.
export function siteShareLink(domain: string, path = '/', tags: Campaign = {}) {
  if (!domain || /[\s/?#@*\\]/u.test(domain) || isLocalDomain(domain))
    return null
  const value = path.trim() || '/'
  if (
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[?#\\%\p{Cc}]/u.test(value)
  )
    return null
  if (value.split('/').some((part) => part === '.' || part === '..'))
    return null

  try {
    const target = new URL(domainUrl(domain))
    if (target.protocol !== 'https:' || isLocalDomain(target.hostname))
      return null
    target.pathname = value
    for (const key of ['source', 'medium', 'campaign'] as const) {
      const tag = tags[key]?.trim()
      if (tag) target.searchParams.set('utm_' + key, tag)
    }
    return target.href.length <= 512 ? target.href : null
  } catch {
    return null
  }
}
