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

export function projectExternalOperationId(
  endpointId: string,
  environment: Environment = 'production',
) {
  return operationPrefix + endpointId + '.' + environment
}

export function isProjectExternalOperation(operationId?: string) {
  return operationId?.startsWith(operationPrefix) ?? false
}

function jsonSection(title: string, value: unknown) {
  return (
    '**' + title + '**\n\n```json\n' + JSON.stringify(value, null, 2) + '\n```'
  )
}

export function withProjectExternalServices(
  services: ApiExplorerService[],
  endpoints: ExternalServiceDocumentation[],
): ApiExplorerService[] {
  const service = services.find(({ id }) => id === EXTERNAL_SERVICES_API_ID)
  if (!service || !endpoints.length) return services

  const templates = new Map(
    service.methods.map((method) => [method.id, method]),
  )
  const byId = new Map(endpoints.map((endpoint) => [endpoint.id, endpoint]))
  const methods: ApiExplorerMethod[] = []
  for (const endpoint of endpoints) {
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

  return services.map((entry) =>
    entry === service
      ? { ...entry, methods: [...entry.methods, ...methods] }
      : entry,
  )
}
