import type {
  OpenApiOperation,
  OpenApiParameter,
  OpenApiSchema,
  OpenApiSpec,
} from './types'

export const EXTERNAL_SERVICES_API_ID = 'externalServices'

const base = '/external-services'
const servicePath = base + '/{endpointId}'
const operationPath = base + '/{parentId}/operations/{endpointId}'
const endpointId = {
  name: 'endpointId',
  in: 'path',
  required: true,
  description: 'The ID of the main service or operation.',
  schema: { type: 'string', example: 'hotels' },
} satisfies OpenApiParameter
const operationId = {
  ...endpointId,
  description: 'The ID of the operation under the main service.',
  schema: { type: 'string', example: 'hotel-details' },
}
const parentId = {
  ...endpointId,
  name: 'parentId',
  description: 'The ID of the main service that owns the operation.',
}
const environment: OpenApiParameter = {
  name: 'environment',
  in: 'path',
  required: true,
  description: 'Which environment to read metrics for.',
  schema: { type: 'string', enum: ['test', 'production'], example: 'test' },
}
const variableKey = {
  ...endpointId,
  name: 'key',
  description: 'The variable name in the main service.',
  schema: { type: 'string', example: 'PARTNER_KEY' },
}
const requestBody = (
  properties: Record<string, OpenApiSchema>,
  required: string[] = [],
) => ({
  required: required.length > 0,
  content: {
    'application/json': { schema: { type: 'object', properties, required } },
  },
})
const input = requestBody({
  input: {
    type: 'object',
    description:
      'Parameters for the selected endpoint. Follow its saved input schema when one is configured.',
    example: { hotelId: 'hotel-1' },
  },
})
const profile = { providers: ['hotel-provider'], filter: '' }
const grants = [
  {
    endpointId: 'hotel-details',
    environment: 'test',
    functionId: 'hotel-provider',
  },
]

const adminDescription =
  'Requires a signed-in project owner or administrator and `X-Appwrite-Mode: admin`. Use the service editor in Build → External service providers to make this request with your Console session.'
const runnableDescription =
  'The caller must have execution access on each configured provider and the optional filter. Pass the request fields inside `input`. The endpoint returns a JSON object with a `data` array. A provider or filter failure returns HTTP 502 with the failing stage.\n\nExample response: `{\"data\":[{\"id\":\"hotel-1\"}]}`.'
const testDescription =
  'Uses the providers and filter configured for Test. The result includes `data` and `metrics`. Test metrics include overall duration and the duration, result count, and success status of each attempted stage.'

function method({
  name,
  summary,
  description,
  group,
  parameters = [],
  body,
  consoleOnly = false,
  noContent = false,
  execution = false,
}: {
  name: string
  summary: string
  description: string
  group: string
  parameters?: OpenApiParameter[]
  body?: OpenApiOperation['requestBody']
  consoleOnly?: boolean
  noContent?: boolean
  execution?: boolean
}): OpenApiOperation {
  return {
    operationId: 'externalServices' + name[0].toUpperCase() + name.slice(1),
    summary,
    description: consoleOnly
      ? description + '\n\n' + adminDescription
      : description,
    tags: [EXTERNAL_SERVICES_API_ID],
    parameters: consoleOnly
      ? [
          ...parameters,
          {
            name: 'X-Appwrite-Mode',
            in: 'header',
            required: true,
            schema: { type: 'string', enum: ['admin'] },
          },
        ]
      : parameters,
    ...(body && { requestBody: body }),
    responses: {
      [noContent ? '204' : '200']: {
        description: noContent ? 'No content' : 'Successful response',
      },
    },
    'x-appwrite': {
      method: name,
      group,
      platforms: consoleOnly || !execution ? ['server'] : ['server', 'client'],
      ...(consoleOnly
        ? { documentationOnly: true, auth: { Admin: [] } }
        : {
            scope: 'executions.write',
            auth: {
              server: { Project: [], Key: [] },
              client: { Project: [], JWT: [] },
            },
          }),
      ...(execution && {
        'rate-limit': 60,
        'rate-time': 60,
        'rate-key': ['projectId', 'url', 'ip'],
      }),
    },
    security: consoleOnly
      ? [{ Project: [], externalServicesConsoleSession: [] }]
      : [
          { Project: [], Key: [] },
          { Project: [], JWT: [] },
          { Project: [], Session: [] },
        ],
  }
}

const paths = {
  [base]: {
    get: method({
      name: 'listEndpoints',
      summary: 'List service endpoints',
      description:
        'Lists configured services and operations. Each item contains its ID, name, and configuration. Operations also include `parentId`. Use this ID when forming the operation URL.',
      group: 'Endpoints',
      consoleOnly: true,
    }),
  },
  [servicePath]: {
    put: method({
      name: 'saveEndpoint',
      summary: 'Save a service endpoint',
      description:
        'Creates or updates an endpoint. Supply `parentId` when creating an operation under an existing main service. Its parent stays fixed after creation. Use `createOnly` to refuse overwriting an existing endpoint. Test and Production may use distinct provider functions and filters. Set `inputSchema` to validate request parameters and `resultSchema` to validate each final item. An optional `providerSchema` validates results before the filter.',
      group: 'Endpoints',
      parameters: [endpointId],
      body: requestBody(
        {
          name: { type: 'string', example: 'Hotel details' },
          parentId: {
            type: 'string',
            description:
              'Main service ID for a new operation. Omit when creating a main service.',
            example: 'hotels',
          },
          createOnly: { type: 'boolean', example: true },
          configuration: {
            type: 'object',
            example: {
              test: profile,
              production: profile,
              inputSchema: {
                type: 'object',
                properties: { hotelId: { type: 'string' } },
                required: ['hotelId'],
              },
              resultSchema: { type: 'object' },
            },
          },
        },
        ['name', 'configuration'],
      ),
      consoleOnly: true,
    }),
    delete: method({
      name: 'deleteEndpoint',
      summary: 'Delete a service endpoint',
      description:
        'Deletes the endpoint and its performance metrics. Remove its operations before deleting a main service. Deleting a main service also deletes its shared variables.',
      group: 'Endpoints',
      parameters: [endpointId],
      consoleOnly: true,
      noContent: true,
    }),
  },
  [servicePath + '/metrics/{environment}']: {
    get: method({
      name: 'getMetrics',
      summary: 'Get service performance',
      description:
        'Returns cumulative request counts and durations for the endpoint, each configured provider, and the optional filter. For an operation, use the operation ID as `endpointId`.',
      group: 'Endpoints',
      parameters: [endpointId, environment],
      consoleOnly: true,
    }),
  },
  [servicePath + '/production']: {
    post: method({
      name: 'runService',
      summary: 'Run a service in production',
      description:
        'Runs the main service using its production configuration. To call a related operation such as hotel details or booking, use the operation endpoint instead.\n\n' +
        runnableDescription,
      group: 'Execution',
      parameters: [endpointId],
      body: input,
      execution: true,
    }),
  },
  [operationPath + '/production']: {
    post: method({
      name: 'runOperation',
      summary: 'Run an operation in production',
      description:
        'Runs one operation under a main service. The main service does not run as part of this request. Use the operation’s own input fields. For example, hotel details may take `input.hotelId`, while a booking operation may need dates and guest details.\n\n' +
        runnableDescription,
      group: 'Execution',
      parameters: [parentId, operationId],
      body: input,
      execution: true,
    }),
  },
  [servicePath + '/test']: {
    post: method({
      name: 'testService',
      summary: 'Test a main service',
      description: testDescription,
      group: 'Execution',
      parameters: [endpointId],
      body: input,
      consoleOnly: true,
      execution: true,
    }),
  },
  [operationPath + '/test']: {
    post: method({
      name: 'testOperation',
      summary: 'Test a service operation',
      description:
        'Uses the operation’s own input and result schemas. ' + testDescription,
      group: 'Execution',
      parameters: [parentId, operationId],
      body: input,
      consoleOnly: true,
      execution: true,
    }),
  },
  [servicePath + '/variables']: {
    get: method({
      name: 'listVariables',
      summary: 'List service variables',
      description:
        'Lists variable names and access rules for a main service. Each rule identifies an endpoint, environment, and provider function. The response omits secret values.',
      group: 'Service variables',
      parameters: [endpointId],
      consoleOnly: true,
    }),
  },
  [servicePath + '/variables/{key}']: {
    put: method({
      name: 'saveVariable',
      summary: 'Save a service variable',
      description:
        'Stores a variable encrypted and grants access to individual provider invocations. Use the main service ID in the URL. Each entry in `permissions.access` selects one endpoint, environment, and provider function. Use an empty array to revoke all access. Omit `value` when changing access alone. An authorized provider reads the value from the JSON request body at `variables.<key>`, for example `req.bodyJson.variables?.PARTNER_KEY` in Node.js.',
      group: 'Service variables',
      parameters: [endpointId, variableKey],
      body: requestBody(
        {
          value: {
            type: 'string',
            description:
              'New secret value, up to 4096 bytes. Required when creating a variable.',
            example: '<PROVIDER_SECRET>',
          },
          permissions: { type: 'object', example: { access: grants } },
        },
        ['permissions'],
      ),
      consoleOnly: true,
    }),
    delete: method({
      name: 'deleteVariable',
      summary: 'Delete a service variable',
      description:
        'Deletes the variable and its access rules. Use the ID of the main service where it was created.',
      group: 'Service variables',
      parameters: [endpointId, variableKey],
      consoleOnly: true,
      noContent: true,
    }),
  },
} satisfies NonNullable<OpenApiSpec['paths']>

export function addExternalServicesToSpec(spec: OpenApiSpec): OpenApiSpec {
  // Keep the fork’s routes beside the upstream spec without editing the installed package.
  return {
    ...spec,
    tags: [
      ...(spec.tags?.filter((tag) => tag.name !== EXTERNAL_SERVICES_API_ID) ??
        []),
      {
        name: EXTERNAL_SERVICES_API_ID,
        description:
          'Run external services and related operations. Configure providers, scoped variables, and performance tracking.',
      },
    ],
    paths: { ...spec.paths, ...paths },
    components: {
      ...spec.components,
      securitySchemes: {
        ...spec.components?.securitySchemes,
        externalServicesConsoleSession: {
          type: 'apiKey',
          in: 'cookie',
          name: 'a_session_console',
          'x-appwrite': { platforms: ['server'] },
        },
      },
    },
  }
}
