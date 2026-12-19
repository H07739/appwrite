import { expect, test } from 'bun:test'
import { sectionOpenApi } from '@/lib/api-explorer/section-openapi'
import {
  currentSection,
  contractOverviewId,
  sectionOverviewId,
  sectionContractOperationId,
  type SectionContractDocumentation,
} from '@/lib/api-explorer/project-external-services'

const operation = {
  id: 'f1',
  name: 'Search',
  inputSchema: {
    type: 'object',
    properties: { query: { type: 'string', minLength: 2 } },
    required: ['query'],
  },
  resultSchema: { type: 'object', properties: { name: { type: 'string' } } },
}
const section: SectionContractDocumentation = {
  id: 'a',
  name: 'الرحلات',
  environment: 'test',
  contracts: [
    {
      id: 'booking',
      name: 'Travel',
      operations: [operation],
      providers: [
        { id: 'first', name: 'Test', bindings: { f1: 'private-function-id' } },
        {
          id: 'disabled',
          name: 'Paused',
          enabled: false,
          bindings: { f1: 'unused' },
        },
        { id: 'partial', name: 'Missing', bindings: {} },
      ],
    },
    {
      id: 'map',
      name: 'Maps',
      operations: [{ ...operation, id: 'f2', inputSchema: { type: 'object' } }],
    },
  ],
}
test('the section stays selected from overview through operation navigation', () => {
  for (const id of [
    sectionOverviewId('a', 'test'),
    contractOverviewId('map', 'test'),
    sectionContractOperationId('f1', 'test'),
  ])
    expect(currentSection([section], id)).toBe(section)
  expect(
    currentSection([section], sectionOverviewId('a', 'production')),
  ).toBeUndefined()
  expect(currentSection([section], 'getAccount')).toBeUndefined()
})
test('Test export groups saved operations and excludes paused providers, bindings and URL credentials', () => {
  const spec = sectionOpenApi(
    section,
    'https://user:pass@host.example/v1/?key=no#private',
    'demo',
  )
  expect(spec.servers).toEqual([{ url: 'https://host.example/v1' }])
  expect(spec.security).toEqual([{ ConsoleSession: [] }])
  expect(Object.keys(spec.paths)).toHaveLength(2)
  const first =
    spec.paths[
      '/external-service-sections/a/contracts/booking/operations/f1/test'
    ]!.post
  const schema = first.requestBody.content['application/json'].schema
  expect(schema.properties.providerId.enum).toEqual(['first'])
  expect(schema.properties.input).toEqual(operation.inputSchema)
  expect(
    first.responses[200].content['application/json'].schema.properties?.data
      ?.items,
  ).toEqual(operation.resultSchema)
  expect(first.parameters.map((p) => p.name)).toEqual([
    'X-Appwrite-Project',
    'X-Appwrite-Mode',
  ])
  expect(first.tags).toEqual(['Travel'])
  expect(JSON.stringify(spec)).not.toContain('private-function-id')
  expect(JSON.stringify(spec)).not.toContain('X-Appwrite-Key')
})
test('production export names auth schemes without storing authentication material', () => {
  const doc = sectionOpenApi(
    { ...section, environment: 'production' },
    'https://example.com/v1',
    'demo',
  )
  expect(doc.security).toEqual([{ ProjectSession: [] }, { ServerKey: [] }])
  expect(doc.components.securitySchemes.ProjectSession?.name).toBe(
    'a_session_demo',
  )
  expect(
    Object.keys(doc.paths).every((path) => path.endsWith('/production')),
  ).toBe(true)
  expect(JSON.stringify(doc)).not.toContain('X-Appwrite-Mode')
})
