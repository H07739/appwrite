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

export type ManagedDnsRecord = {
  type: string
  name: string
  ttl?: number
  group?: { type: string }
  [field: string]: unknown
}

type OrganizationDnsRecords =
  | { available: false }
  | {
      available: true
      zone: string
      fields: Record<string, string[]>
      numberFields: string[]
      records: ManagedDnsRecord[]
      total: number
      limit: number
    }

export function organizationDnsQueryOptions(
  orgId: string,
  zone: string,
  offset: number,
) {
  return queryOptions({
    queryKey: ['organization-dns', orgId, zone, offset],
    queryFn: (): Promise<OrganizationDnsRecords> => {
      const url = new URL(endpoint(orgId).href + '/dns')
      url.searchParams.set('offset', String(offset))
      return sdk.forConsole.client.call('get', url)
    },
    retry: false,
  })
}

export function updateOrganizationDnsRecord(
  orgId: string,
  operation: 'save' | 'replace' | 'delete',
  record: ManagedDnsRecord,
  previous?: ManagedDnsRecord,
): Promise<void> {
  return sdk.forConsole.client.call(
    'patch',
    new URL(endpoint(orgId).href + '/dns'),
    { 'content-type': 'application/json' },
    { operation, record, previous },
  )
}

type OrganizationDnsConnection = {
  zone: string
  managedByServer: boolean
  connected: boolean
  hasStoredConnection: boolean
  canConfigure: boolean
}

function connectionEndpoint(orgId: string): URL {
  return new URL(endpoint(orgId).href + '/dns/connection')
}

export function organizationDnsConnectionQueryOptions(
  orgId: string,
  zone: string,
) {
  return queryOptions({
    queryKey: ['organization-dns-connection', orgId, zone],
    queryFn: (): Promise<OrganizationDnsConnection> =>
      sdk.forConsole.client.call('get', connectionEndpoint(orgId)),
    retry: false,
  })
}

export function updateOrganizationDnsConnection(
  orgId: string,
  data:
    | { operation: 'connect'; zone: string; key: string; secret: string }
    | { operation: 'disconnect' },
): Promise<void> {
  return sdk.forConsole.client.call(
    'patch',
    connectionEndpoint(orgId),
    { 'content-type': 'application/json' },
    data,
  )
}
