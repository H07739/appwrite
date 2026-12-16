import { queryOptions } from '@tanstack/react-query'
import { sdk } from '@/lib/appwrite/sdk'

export type OrganizationDomain = {
  domain: string
  recordName: string
  recordValue: string
  verified: boolean | null
  console?: {
    available: boolean
    state: 'disabled' | 'pending' | 'active' | 'error'
  }
}

function endpoint(orgId: string): URL {
  return new URL(
    sdk.forConsole.client.config.endpoint +
      '/teams/' +
      encodeURIComponent(orgId) +
      '/domain',
  )
}

export function getOrganizationDomain(
  orgId: string,
  verify = false,
): Promise<OrganizationDomain> {
  const url = endpoint(orgId)
  if (verify) url.searchParams.set('verify', 'true')
  return sdk.forConsole.client.call('get', url)
}

export function updateOrganizationDomain(
  orgId: string,
  domain: string,
  consoleAction?: 'enable' | 'disable',
): Promise<OrganizationDomain> {
  return sdk.forConsole.client.call(
    'patch',
    endpoint(orgId),
    { 'content-type': 'application/json' },
    { domain, consoleAction },
  )
}

export function organizationDomainQueryOptions(
  orgId: string | undefined,
  verify = false,
) {
  return queryOptions({
    queryKey: ['organization-domain', orgId, verify],
    queryFn: () => getOrganizationDomain(orgId!, verify),
    enabled: !!orgId,
    staleTime: 30_000,
    retry: false,
  })
}
