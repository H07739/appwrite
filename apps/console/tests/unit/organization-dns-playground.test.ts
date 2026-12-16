import { expect, test } from 'bun:test'
import { buildCurlCommand } from '@/lib/api-explorer/build-curl-command'
import { loadParsedApiSpec } from '@/lib/api-explorer/load-spec'
import {
  filterAllowedServices,
  groupServicesByProduct,
} from '@/lib/api-explorer/services'

test('the Playground documents DNS operations using the Console session', async () => {
  const spec = await loadParsedApiSpec('server')
  const dns = groupServicesByProduct(filterAllowedServices(spec.services))
    .find(({ id }) => id === 'platform')
    ?.services.find(({ id }) => id === 'organization-dns')
  const method = dns?.methods.find(
    ({ id }) => id === 'updateOrganizationDnsRecord',
  )
  if (!method) throw new Error('Organization DNS is missing from Playground')
  expect(method.path).toBe('/teams/{teamId}/domain/dns')
  expect(method.xAppwrite?.documentationOnly).toBe(true)
  const curl = buildCurlCommand({
    config: {
      endpoint: 'https://example.com/v1',
      projectId: 'example',
      apiKey: 'hidden',
    },
    method,
    pathParams: { teamId: 'organization' },
    queryParams: {},
  })
  expect(curl).toContain('X-Appwrite-Project: console')
  expect(curl).toContain('--cookie "$APPWRITE_CONSOLE_COOKIE"')
  expect(curl).not.toContain('X-Appwrite-Key')
  expect(curl).not.toContain('X-Appwrite-Mode')
  const connection = dns?.methods.find(
    ({ id }) => id === 'updateOrganizationDnsConnection',
  )
  expect(connection?.path).toBe('/teams/{teamId}/domain/dns/connection')
  expect(connection?.xAppwrite?.documentationOnly).toBe(true)
  const siteDomain = spec.services
    .flatMap(({ methods }) => methods)
    .find(
      ({ path, httpMethod }) =>
        path === '/proxy/rules/site' && httpMethod.toLowerCase() === 'post',
    )
  expect(siteDomain?.path).toBe('/proxy/rules/site')
  expect(siteDomain?.description).toContain('Spaceship')
})
