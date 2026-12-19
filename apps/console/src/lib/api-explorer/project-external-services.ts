import { buildSampleValue } from './parse-spec'
import { EXTERNAL_SERVICES_API_ID } from './external-services-spec'
import type {
  ApiExplorerMethod,
  ApiExplorerService,
  OpenApiSchema,
} from './types'

const operationPrefix = 'externalServices.project.'
type Environment = 'production' | 'test'

export type ExternalServiceDocumentation = {
  id: string
  name: string
  parentId?: string
  configuration: {
    contract?: {
      mode: 'stream' | 'direct'
      requireOfferId?: boolean
      fallback?: boolean
    }
    inputSchema?: OpenApiSchema | null
    resultSchema: OpenApiSchema & {
      'x-operations'?: { endpointId: string; field: string }[]
    }
  }
}

export type SectionContractDocumentation = {
  id: string
  name: string
  environment: Environment
  contracts: {
    id: string
    name: string
    operations: {
      id: string
      name: string
      inputSchema: OpenApiSchema
      resultSchema: OpenApiSchema
    }[]
    providers?: {
      id: string
      name: string
      enabled?: boolean
      bindings: Record<string, string>
    }[]
  }[]
}

export function completeContractProviders(
  contract: SectionContractDocumentation['contracts'][number],
) {
  return (contract.providers ?? []).filter(
    ({ bindings, enabled }) =>
      enabled !== false &&
      contract.operations.every(({ id }) => Boolean(bindings[id])),
  )
}

type SectionContract = SectionContractDocumentation['contracts'][number]

export function currentSection(
  sections: SectionContractDocumentation[],
  operationId?: string,
) {
  if (!isSectionContractOperation(operationId)) return undefined
  return sections.find(
    (section) =>
      sectionOverviewId(section.id, section.environment) === operationId ||
      section.contracts.some(
        (contract) =>
          contractOverviewId(contract.id, section.environment) ===
            operationId ||
          contract.operations.some(
            (operation) =>
              sectionContractOperationId(operation.id, section.environment) ===
              operationId,
          ),
      ),
  )
}

// Both the Playground and the standalone OpenAPI download use the same contract.
export function sectionOperationDefinition(
  section: SectionContractDocumentation,
  contract: SectionContract,
  operation: SectionContract['operations'][number],
  providers = completeContractProviders(contract),
) {
  const path =
    '/external-service-sections/' +
    encodeURIComponent(section.id) +
    '/contracts/' +
    encodeURIComponent(contract.id) +
    '/operations/' +
    encodeURIComponent(operation.id) +
    '/' +
    section.environment
  const result: OpenApiSchema = {
    type: 'object',
    required: ['data', 'providerId', 'correlationId'],
    properties: {
      data: { type: 'array', items: operation.resultSchema },
      providerId: { type: 'string' },
      correlationId: { type: 'string' },
      ...(section.environment === 'test' && {
        metrics: { type: 'object' },
      }),
    },
  }

  const requestBody = {
    required: true,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          required: [
            'providerId',
            ...(operation.inputSchema.required?.length ? ['input'] : []),
          ],
          properties: {
            providerId: {
              type: 'string',
              ...(providers.length > 0 && {
                enum: providers.map(({ id }) => id),
              }),
            },
            input: operation.inputSchema,
            offerId: {
              type: 'string',
              description: 'Optional reference passed to the Function.',
            },
          },
        },
      },
    },
  }
  return { path, result, requestBody }
}

export function sectionContractDocumentationKey(projectId?: string) {
  return ['project', projectId, 'section-contract-documentation'] as const
}

export function sectionOverviewId(sectionId: string, environment: Environment) {
  return projectExternalOperationId('section.' + sectionId, environment)
}

export function contractOverviewId(
  contractId: string,
  environment: Environment,
) {
  return projectExternalOperationId(
    'contract-overview.' + contractId,
    environment,
  )
}

export function sectionContractOperationId(
  operationId: string,
  environment: Environment,
) {
  return projectExternalOperationId('contract.' + operationId, environment)
}

export function projectExternalOperationId(
  endpointId: string,
  environment: Environment = 'production',
) {
  return operationPrefix + endpointId + '.' + environment
}

export function isSectionContractOperation(operationId?: string) {
  return ['section.', 'contract-overview.', 'contract.'].some((prefix) =>
    operationId?.startsWith(operationPrefix + prefix),
  )
}

export function isProjectExternalOperation(operationId?: string) {
  return operationId?.startsWith(operationPrefix) ?? false
}

function jsonSection(title: string, value: unknown) {
  return (
    '**' + title + '**\n\n```json\n' + JSON.stringify(value, null, 2) + '\n```'
  )
}

function docLink(name: string, operationId: string) {
  const label = name.replace(/[\r\n]/g, ' ').replace(/[\\\[\]*_`<>]/g, '\\$&')
  const search = new URLSearchParams({
    service: EXTERNAL_SERVICES_API_ID,
    operation: operationId,
  })
  return '[' + label + '](?' + search + ')'
}

function overview(
  template: ApiExplorerMethod,
  section: SectionContractDocumentation,
  operationId: string,
  summary: string,
  description: string[],
): ApiExplorerMethod {
  return {
    ...template,
    id: operationId,
    operationId,
    summary,
    description: description.join('\n\n'),
    path: '',
    resourceGroup: section.name,
    parameters: [],
    documentationOverview: true,
  }
}

export function withProjectExternalServices(
  services: ApiExplorerService[],
  endpoints: ExternalServiceDocumentation[],
  sections?: SectionContractDocumentation[],
): ApiExplorerService[] {
  const service = services.find(({ id }) => id === EXTERNAL_SERVICES_API_ID)
  if (!service || (!endpoints.length && !sections)) return services

  const templates = new Map(
    service.methods.map((method) => [method.id, method]),
  )
  const byId = new Map(endpoints.map((endpoint) => [endpoint.id, endpoint]))
  const methods: ApiExplorerMethod[] = []
  for (const endpoint of sections ? [] : endpoints) {
    const parent = endpoint.parentId
    const path = parent
      ? '/external-services/' +
        encodeURIComponent(parent) +
        '/operations/' +
        encodeURIComponent(endpoint.id)
      : '/external-services/' + encodeURIComponent(endpoint.id)

    const contract = endpoint.configuration.contract
    const contractDescription =
      contract?.mode === 'stream'
        ? 'This operation streams NDJSON. Read each provider_result as it arrives. A provider_error only affects that provider. The final done event summarizes the request.'
        : contract?.mode === 'direct'
          ? 'Send the provider ID from the search stream and the selected offer ID when required. This operation returns one JSON response.'
          : undefined
    const input = endpoint.configuration.inputSchema ?? { type: 'object' }
    const action = parent
      ? byId
          .get(parent)
          ?.configuration.resultSchema[
            'x-operations'
          ]?.find((operation) => operation.endpointId === endpoint.id)
      : undefined
    const result: OpenApiSchema = {
      type: 'object',
      required: ['data'],
      properties: {
        data: { type: 'array', items: endpoint.configuration.resultSchema },
      },
    }

    for (const environment of ['production', 'test'] as const) {
      const template = templates.get(
        environment === 'production'
          ? parent
            ? 'runOperation'
            : 'runService'
          : parent
            ? 'testOperation'
            : 'testService',
      )
      if (!template) continue

      const operationId = projectExternalOperationId(endpoint.id, environment)
      methods.push({
        ...template,
        id: operationId,
        operationId,
        summary:
          environment === 'test' ? endpoint.name + ' (Test)' : endpoint.name,
        path: path + '/' + environment,
        resourceGroup: 'Project services',
        parameters: template.parameters.filter(
          (parameter) => parameter.in !== 'path',
        ),
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  input,
                  ...(!contract && {
                    stream: { type: 'boolean', default: false },
                  }),
                  ...(contract?.mode === 'direct' && {
                    providerId: {
                      type: 'string',
                      description: 'Provider ID returned in the search stream.',
                    },
                    offerId: {
                      type: 'string',
                      description: 'Reference issued for this provider.',
                    },
                  }),
                },
                ...(contract?.mode === 'direct' && {
                  required: [
                    'providerId',
                    ...(contract.requireOfferId ? ['offerId'] : []),
                  ],
                }),
              },
            },
          },
        },
        description: [
          contractDescription ?? template.description,
          ...(endpoint.configuration.inputSchema
            ? [jsonSection('Request input schema', input)]
            : []),
          ...(parent &&
          action &&
          input.properties?.[action.field]?.type === 'string'
            ? [
                jsonSection(
                  'Copy this field from a selected main service result',
                  {
                    source:
                      '/external-services/' +
                      encodeURIComponent(parent) +
                      '/' +
                      environment,
                    resultField: action.field,
                    inputField: action.field,
                  },
                ),
              ]
            : []),
          jsonSection(
            contract?.mode === 'stream'
              ? 'Final data and normalized provider items'
              : 'Response data schema',
            result,
          ),
        ]
          .filter(Boolean)
          .join('\n\n'),
      })
    }
  }

  const catalogTemplate = templates.get('listContracts')
  for (const section of sections ?? []) {
    const template = templates.get(
      section.environment === 'test'
        ? 'testOperation'
        : 'executeSectionContractOperation',
    )
    const sectionId = sectionOverviewId(section.id, section.environment)
    const environment = section.environment === 'test' ? 'Test' : 'Production'
    if (catalogTemplate) {
      methods.push(
        overview(
          catalogTemplate,
          section,
          sectionId,
          section.name + ' / Section overview',
          [
            '**Environment**  \n' + environment,
            '**How to use this section**',
            '1. Open a contract below to see what it supports.\n2. Open an operation and follow its authentication and request instructions.\n3. Use the provider test panel in the Console for Test operations or the operation URL for Production.',
            '**Contracts**',
            section.contracts.length
              ? section.contracts
                  .map(
                    (contract) =>
                      '- ' +
                      docLink(
                        contract.name,
                        contractOverviewId(contract.id, section.environment),
                      ) +
                      ' (' +
                      contract.operations.length +
                      ')',
                  )
                  .join('\n')
              : 'This section has no contracts yet.',
          ],
        ),
      )
    }

    for (const contract of section.contracts) {
      const contractId = contractOverviewId(contract.id, section.environment)
      const contractLink = docLink(contract.name, contractId)
      if (catalogTemplate) {
        methods.push(
          overview(
            catalogTemplate,
            section,
            contractId,
            contract.name + ' / Contract overview',
            [
              '**Section**  \n' + docLink(section.name, sectionId),
              '**Environment**  \n' + environment,
              '**How to use this contract**',
              'Choose an operation and a provider. Send the provider ID in `providerId` and the operation fields in `input`. Read the provider’s validated items from `data` in the response.',
              '**Operations**',
              contract.operations.length
                ? contract.operations
                    .map(
                      ({ id, name }) =>
                        '- ' +
                        docLink(
                          name,
                          sectionContractOperationId(id, section.environment),
                        ),
                    )
                    .join('\n')
                : 'This contract has no operations yet.',
            ],
          ),
        )
      }
      if (!template) continue
      const providers = completeContractProviders(contract)
      for (const operation of contract.operations) {
        const operationId = sectionContractOperationId(
          operation.id,
          section.environment,
        )
        const { path, result, requestBody } = sectionOperationDefinition(
          section,
          contract,
          operation,
          providers,
        )
        const sampleInput = Object.fromEntries(
          (operation.inputSchema.required ?? []).flatMap((key) => {
            const field = operation.inputSchema.properties?.[key]
            if (!field) return []
            const sample = buildSampleValue(field)
            return [[key, sample === '' ? '<' + key + '>' : sample]]
          }),
        )
        methods.push({
          ...template,
          id: operationId,
          operationId,
          summary:
            contract.name +
            ' / ' +
            operation.name +
            (section.environment === 'test' ? ' (Test)' : ''),
          resourceGroup: section.name,
          path,
          parameters: template.parameters.filter(
            ({ in: location }) => location !== 'path',
          ),
          requestBody,
          rawResponses: {
            '200': {
              description: 'Operation result',
              content: { 'application/json': { schema: result } },
            },
          } as ApiExplorerMethod['rawResponses'],
          description: [
            docLink(section.name, sectionId) + ' / ' + contractLink,
            '**How to call this operation**',
            section.environment === 'test'
              ? 'Runs in Test. Choose a provider, enter the operation inputs, and select Run test. Playground uses your Console session. For cURL, send X-Appwrite-Mode: admin with a Console administrator session.'
              : 'Runs in Production and can change live data. Send X-Appwrite-Project and authenticate with a server API key scoped to executions.write or an authorized user session. The caller needs execute access to the mapped Function.',
            '1. Choose a provider ID below.\n2. Replace the example values with your request data and send JSON to the POST URL above.\n3. Read the resulting items from `data`. Use `correlationId` when tracing the request.',
            jsonSection('Example request body', {
              providerId: providers[0]?.id ?? '<provider-id>',
              input: sampleInput,
            }),
            providers.length
              ? jsonSection(
                  'Enabled providers',
                  providers.map(({ id, name }) => ({ id, name })),
                )
              : 'Enable a provider and map all contract operations before calling this endpoint.',
            jsonSection('Request input schema', operation.inputSchema),
            jsonSection('Response data schema', result),
          ].join('\n\n'),
        })
      }
    }
  }

  return services.map((entry) =>
    entry === service
      ? {
          ...entry,
          methods: sections
            ? [
                ...methods,
                ...entry.methods.filter(
                  ({ resourceGroup }) => resourceGroup === 'Sections',
                ),
              ]
            : [...entry.methods, ...methods],
        }
      : entry,
  )
}
