import { expect, test } from 'bun:test'
import { buildCurlCommand } from '@/lib/api-explorer/build-curl-command'
import { buildSampleValue } from '@/lib/api-explorer/parse-spec'
import { loadParsedApiSpec } from '@/lib/api-explorer/load-spec'
import {
  contractOverviewId,
  projectExternalOperationId,
  sectionContractOperationId,
  sectionOverviewId,
  type SectionContractDocumentation,
  withProjectExternalServices,
  type ExternalServiceDocumentation,
} from '@/lib/api-explorer/project-external-services'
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

  const status = service?.methods.find(
    ({ id }) => id === 'updateExternalContractProviderStatus',
  )
  expect(status?.path).toBe(
    '/external-service-sections/{sectionId}/contracts/{contractId}/providers/{providerId}/status',
  )
  expect(status?.xAppwrite?.documentationOnly).toBe(true)
  expect(
    status?.requestBody?.content?.['application/json']?.schema?.required,
  ).toEqual(['enabled'])
  if (!status) throw new Error('Missing provider status reference')
  const toggle = buildCurlCommand({
    config: { endpoint: 'https://example.com/v1', projectId: 'example' },
    method: status,
    pathParams: { sectionId: 's', contractId: 'c', providerId: 'p' },
    queryParams: {},
    body: '{"enabled":false}',
  })
  expect(toggle).toContain('PATCH')
  expect(toggle).toContain(
    '/external-service-sections/s/contracts/c/providers/p/status',
  )
  expect(toggle).toContain('X-Appwrite-Mode: admin')
  expect(toggle).not.toContain('X-Appwrite-Key')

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
  expect(clientService?.methods.map(({ id }) => id).sort()).toEqual(
    ['runOperation', 'runService', 'executeSectionContractOperation'].sort(),
  )
})

test('Playground generates project-specific methods from saved contracts', async () => {
  const parsed = await loadParsedApiSpec('server')
  const inputSchema = {
    type: 'object',
    properties: { ref: { type: 'string', description: 'Selection reference' } },
    required: ['ref'],
  }
  const endpoints: ExternalServiceDocumentation[] = [
    {
      id: 'inventory',
      name: 'Inventory',
      configuration: {
        resultSchema: {
          type: 'object',
          properties: { ref: { type: 'string' } },
          'x-operations': [{ endpointId: 'availability', field: 'ref' }],
        },
      },
    },
    {
      id: 'availability',
      parentId: 'inventory',
      name: 'Availability',
      configuration: {
        inputSchema,
        resultSchema: {
          type: 'object',
          properties: { inStock: { type: 'boolean' } },
        },
      },
    },
  ]
  const find = (id: string, environment?: 'test' | 'production') =>
    withProjectExternalServices(parsed.services, endpoints)
      .find((service) => service.id === 'externalServices')
      ?.methods.find(
        (method) =>
          method.operationId === projectExternalOperationId(id, environment),
      )

  expect(find('inventory')?.path).toBe(
    '/external-services/inventory/production',
  )
  const production = find('availability')
  expect(production?.path).toBe(
    '/external-services/inventory/operations/availability/production',
  )
  expect(production?.parameters).toEqual([])
  expect(production?.scope).toBe('executions.write')
  expect(
    production?.requestBody?.content?.['application/json']?.schema?.properties
      ?.input,
  ).toEqual(inputSchema)
  expect(production?.description).toContain('"inStock"')
  expect(production?.description).toContain('"resultField": "ref"')
  expect(find('availability', 'test')?.xAppwrite?.documentationOnly).toBe(true)

  endpoints[1]!.name = 'Stock status'
  expect(find('availability')?.summary).toBe('Stock status')
  endpoints.pop()
  expect(find('availability')).toBeUndefined()
  expect(
    parsed.services.find(({ id }) => id === 'externalServices')?.methods,
  ).not.toContain(production)
})

test('saved section operations generate environment-specific references', async () => {
  const parsed = await loadParsedApiSpec('server')
  const sections: SectionContractDocumentation[] = [
    {
      id: 'ip-section',
      name: 'IP lookups',
      environment: 'test',
      contracts: [
        {
          id: 'ip-contract',
          name: 'IP information',
          operations: [
            {
              id: 'country',
              name: 'get-country',
              inputSchema: {
                type: 'object',
                required: ['ip'],
                properties: { ip: { type: 'string' } },
              },
              resultSchema: {
                type: 'object',
                properties: { countryCode: { type: 'string' } },
              },
            },
          ],
          providers: [
            {
              id: 'ready',
              name: 'IP lookup',
              bindings: { country: 'internal-function' },
            },
            {
              id: 'paused',
              name: 'Paused lookup',
              bindings: { country: 'internal-function' },
              enabled: false,
            },
            { id: 'incomplete', name: 'Pending', bindings: {} },
          ],
        },
      ],
    },
  ]
  const section = sections[0]!
  const operation = section.contracts[0]!.operations[0]!
  const find = (environment: 'test' | 'production') =>
    withProjectExternalServices(parsed.services, [], sections)
      .find(({ id }) => id === 'externalServices')
      ?.methods.find(
        ({ id }) => id === sectionContractOperationId('country', environment),
      )

  const guides = () =>
    withProjectExternalServices(parsed.services, [], sections).find(
      ({ id }) => id === 'externalServices',
    )?.methods ?? []
  const sectionGuide = guides().find(
    ({ id }) => id === sectionOverviewId(section.id, 'test'),
  )
  const contractGuide = guides().find(
    ({ id }) => id === contractOverviewId(section.contracts[0]!.id, 'test'),
  )
  expect(sectionGuide?.documentationOverview).toBe(true)
  expect(sectionGuide?.description).toContain('How to use this section')
  expect(sectionGuide?.description).toContain(
    contractGuide?.id ?? 'missing guide',
  )
  expect(contractGuide?.documentationOverview).toBe(true)
  expect(contractGuide?.description).toContain(
    sectionContractOperationId(operation.id, 'test'),
  )
  expect(contractGuide?.description).toContain('providerId')

  const testMethod = find('test')
  expect(testMethod?.resourceGroup).toBe('IP lookups')
  expect(testMethod?.path).toBe(
    '/external-service-sections/ip-section/contracts/ip-contract/operations/country/test',
  )
  expect(testMethod?.xAppwrite?.documentationOnly).toBe(true)
  expect(
    testMethod?.requestBody?.content?.['application/json']?.schema?.properties
      ?.providerId?.enum,
  ).toEqual(['ready'])
  expect(testMethod?.description).toContain('"countryCode"')
  expect(testMethod?.description).toContain('Example request body')
  expect(testMethod?.description).toContain('"ip": "<ip>"')
  expect(testMethod?.description).toContain('"providerId": "ready"')
  expect(testMethod?.description).not.toContain('internal-function')
  expect(testMethod?.description).not.toContain('Paused lookup')
  const providers = section.contracts[0]!.providers!
  providers[0]!.enabled = false
  expect(find('test')?.description).toContain('Enable a provider')
  providers[1]!.enabled = true
  expect(find('test')?.description).toContain('"providerId": "paused"')
  expect(find('production')).toBeUndefined()

  section.environment = 'production'
  operation.resultSchema.properties = { countryName: { type: 'string' } }
  expect(find('production')?.description).toContain('"countryName"')
  expect(find('production')?.description).not.toContain('"countryCode"')
  expect(find('production')?.xAppwrite?.documentationOnly).toBeUndefined()
  expect(find('test')).toBeUndefined()

  section.contracts[0]!.operations = []
  expect(find('production')).toBeUndefined()
  expect(
    guides().find(
      ({ id }) =>
        id === contractOverviewId(section.contracts[0]!.id, 'production'),
    )?.description,
  ).toContain('This contract has no operations yet.')
  section.contracts = []
  expect(
    guides().find(
      ({ id }) => id === sectionOverviewId(section.id, 'production'),
    )?.description,
  ).toContain('This section has no contracts yet.')
})

test('project Playground leads with saved sections and omits legacy references and examples', async () => {
  const { services } = await loadParsedApiSpec('server')
  const sections = [
    { id: 'ip', name: 'IP', environment: 'test', contracts: [] },
  ] satisfies SectionContractDocumentation[]
  const legacyEndpoints: ExternalServiceDocumentation[] = [
    {
      id: 'hotels',
      name: 'Legacy hotel lookup',
      configuration: { resultSchema: { type: 'object' } },
    },
  ]
  const methods =
    withProjectExternalServices(services, legacyEndpoints, sections).find(
      ({ id }) => id === 'externalServices',
    )?.methods ?? []
  expect(methods[0]?.id).toBe(sectionOverviewId('ip', 'test'))
  expect(methods.some(({ id }) => id === 'createContract')).toBe(true)
  expect(
    methods.some(({ path }) => path.startsWith('/external-services')),
  ).toBe(false)
  expect(JSON.stringify(methods)).not.toMatch(/hotel/i)
  const emptyCatalog =
    withProjectExternalServices(services, legacyEndpoints, []).find(
      ({ id }) => id === 'externalServices',
    )?.methods ?? []
  expect(emptyCatalog.some(({ id }) => id === 'listSections')).toBe(true)
  expect(
    emptyCatalog.some(({ id }) => id === projectExternalOperationId('hotels')),
  ).toBe(false)
})

test('generated numeric examples respect contract bounds and explicit defaults', () => {
  expect(buildSampleValue({ type: 'integer', minimum: 1 })).toBe(1)
  expect(buildSampleValue({ type: 'integer', minimum: 1.5 })).toBe(2)
  expect(buildSampleValue({ type: 'integer', maximum: -1.5 })).toBe(-2)
  expect(buildSampleValue({ type: 'number', minimum: 0.5 })).toBe(0.5)
  expect(buildSampleValue({ type: 'integer', minimum: 0, default: 3 })).toBe(3)
  expect(buildSampleValue({ type: 'number' })).toBe(0)
})
