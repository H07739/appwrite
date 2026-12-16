import { expect, test } from 'bun:test'
import { buildCurlCommand } from '@/lib/api-explorer/build-curl-command'
import { loadParsedApiSpec } from '@/lib/api-explorer/load-spec'
import { filterAllowedServices } from '@/lib/api-explorer/services'

test('Playground documents nested operations and their scoped variables', async () => {
  const parsed = await loadParsedApiSpec('server')
  const service = filterAllowedServices(parsed.services).find(
    ({ id }) => id === 'externalServices',
  )
  const operation = service?.methods.find(({ id }) => id === 'runOperation')
  expect(operation?.path).toBe(
    '/external-services/{parentId}/operations/{endpointId}/production',
  )
  expect(operation?.parameters.map(({ name }) => name)).toEqual([
    'parentId',
    'endpointId',
  ])
  expect(operation?.scope).toBe('executions.write')
  expect(operation?.xAppwrite?.documentationOnly).toBeUndefined()

  const variable = service?.methods.find(({ id }) => id === 'saveVariable')
  expect(variable?.xAppwrite?.documentationOnly).toBe(true)
  if (!variable) throw new Error('Missing variable reference')
  const curl = buildCurlCommand({
    config: { endpoint: 'https://example.com/v1', projectId: 'example' },
    method: variable,
    pathParams: { endpointId: 'hotels', key: 'PARTNER_KEY' },
    queryParams: {},
    body: '{"permissions":{"access":[]}}',
  })
  expect(curl).toContain('/external-services/hotels/variables/PARTNER_KEY')
  expect(curl).toContain('X-Appwrite-Mode: admin')
  expect(curl).toContain('--cookie "$APPWRITE_CONSOLE_COOKIE"')
  expect(curl).not.toContain('X-Appwrite-Key')

  const client = await loadParsedApiSpec('client')
  const clientService = client.services.find(
    ({ id }) => id === 'externalServices',
  )
  expect(clientService?.methods.map(({ id }) => id).sort()).toEqual([
    'runOperation',
    'runService',
  ])
})
