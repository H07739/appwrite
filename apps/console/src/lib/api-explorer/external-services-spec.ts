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
  stream: {
    type: 'boolean',
    description:
      'Enable progressive provider outcomes as newline-delimited JSON. Leave false for one JSON response.',
    default: false,
  },
  providerId: {
    type: 'string',
    description: 'The target for a direct contract operation.',
  },
  offerId: {
    type: 'string',
    description: 'Provider-specific reference for direct execution.',
  },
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
  'Uses the providers and filter configured for Test. The result includes `data` and `metrics`. A configured contract determines whether the response is JSON or NDJSON. Test metrics include overall duration and the duration, result count, and success status of each attempted stage.'

const streamingDescription =
  'To receive results as providers finish, set `stream` to `true`. The response uses `application/x-ndjson`. Read one JSON object per line. `started` gives the provider count. Each `provider` gives a 1-based provider number, item count, and available data. `provider_error` reports a failed provider while the others continue. The last `complete` line carries the final `data`, `failedProviders`, and a status of `complete`, `partial`, or `failed`. If the endpoint has a result filter, provider events report progress only and the last line carries the filtered results. Use a streaming client such as `curl -N`, or open **Try service** in the Console to watch results arrive.\n\nFor a configured streaming contract, NDJSON is automatic. Events use `provider_result` with `providerId`, `latencyMs`, and `normalizedData`, or `provider_error` with a stable error code. The final `done` contains `queriedProviders`, `succeededProviders`, and `failedProviders`. Events share a `correlationId`. For direct contracts, provide `providerId` and the `offerId` required by the operation.'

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
  describeStreaming = execution,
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
  describeStreaming?: boolean
}): OpenApiOperation {
  return {
    operationId: 'externalServices' + name[0].toUpperCase() + name.slice(1),
    summary,
    description: [
      description,
      ...(describeStreaming ? [streamingDescription] : []),
      ...(consoleOnly ? [adminDescription] : []),
    ].join('\n\n'),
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

const sectionId = {
  ...endpointId,
  name: 'sectionId',
  description: 'Section ID.',
  schema: { type: 'string', example: 'section-id' },
}
const contractId = {
  ...endpointId,
  name: 'contractId',
  description: 'Contract ID.',
  schema: { type: 'string', example: 'contract-id' },
}
const sectionOperationId = {
  ...endpointId,
  name: 'operationId',
  description: 'Contract operation ID.',
  schema: { type: 'string', example: 'operation-id' },
}
const contractProviderId = {
  ...endpointId,
  name: 'providerId',
  description: 'Contract provider ID.',
  schema: { type: 'string', example: 'provider-id' },
}
const contractPath = '/external-service-sections/{sectionId}/contracts'

const paths: NonNullable<OpenApiSpec['paths']> = {
  [contractPath]: {
    get: method({
      name: 'listContracts',
      summary: 'List section contracts',
      description:
        'Returns the contracts and operation schemas in this section.',
      group: 'Sections',
      consoleOnly: true,
      parameters: [sectionId],
    }),
    post: {
      ...method({
        name: 'createContract',
        summary: 'Create a section contract',
        description: 'Creates a named contract inside the section.',
        group: 'Sections',
        consoleOnly: true,
        parameters: [sectionId],
        body: requestBody(
          { name: { type: 'string', example: 'IP information' } },
          ['name'],
        ),
      }),
      responses: { '201': { description: 'Contract created' } },
    },
  },
  [contractPath + '/{contractId}']: {
    delete: method({
      name: 'deleteContract',
      summary: 'Delete a section contract',
      description:
        'Deletes the contract, its operations and provider mappings. Existing Functions remain available.',
      group: 'Sections',
      consoleOnly: true,
      noContent: true,
      parameters: [sectionId, contractId],
    }),
  },
  [contractPath + '/{contractId}/operations']: {
    post: {
      ...method({
        name: 'createContractOperation',
        summary: 'Create a contract operation',
        description:
          'Saves an operation with its input and result item schemas. Set additionalProperties to false for each object. Operation execution is configured separately.',
        group: 'Sections',
        consoleOnly: true,
        parameters: [sectionId, contractId],
        body: requestBody(
          {
            name: { type: 'string', example: 'search' },
            inputSchema: {
              type: 'object',
              example: { type: 'object', additionalProperties: false },
            },
            resultSchema: {
              type: 'object',
              example: { type: 'object', additionalProperties: false },
            },
          },
          ['name', 'inputSchema', 'resultSchema'],
        ),
      }),
      responses: { '201': { description: 'Operation created' } },
    },
  },

  '/external-service-sections': {
    get: method({
      name: 'listSections',
      summary: 'List external service sections',
      description:
        'Returns the saved sections and their environments in this project.',
      group: 'Sections',
      consoleOnly: true,
    }),
    post: {
      ...method({
        name: 'createSection',
        summary: 'Create an external service section',
        description:
          'Creates a section by name and environment. The service generates the section identifier.',
        group: 'Sections',
        consoleOnly: true,
        body: requestBody(
          {
            name: { type: 'string', example: 'IP lookups' },
            environment: { type: 'string', enum: ['test', 'production'] },
          },
          ['name', 'environment'],
        ),
      }),
      responses: { '201': { description: 'Section created' } },
    },
  },
  [contractPath + '/{contractId}/operations/{operationId}']: {
    delete: method({
      name: 'deleteContractOperation',
      summary: 'Delete a contract operation',
      description:
        'Deletes the operation and removes its bindings from every provider in the contract. Other operations and Functions remain available.',
      group: 'Sections',
      consoleOnly: true,
      noContent: true,
      parameters: [sectionId, contractId, sectionOperationId],
    }),
    put: method({
      name: 'updateContractOperation',
      summary: 'Update contract operation schemas',
      description:
        'Replaces the input and result item schemas of an existing operation. Each object must set additionalProperties to false.',
      group: 'Sections',
      consoleOnly: true,
      parameters: [sectionId, contractId, sectionOperationId],
      body: requestBody(
        {
          inputSchema: {
            type: 'object',
            example: { type: 'object', additionalProperties: false },
          },
          resultSchema: {
            type: 'object',
            example: { type: 'object', additionalProperties: false },
          },
        },
        ['inputSchema', 'resultSchema'],
      ),
    }),
  },
  [contractPath + '/{contractId}/providers']: {
    post: method({
      name: 'saveContractProvider',
      summary: 'Save a Node.js contract provider',
      description:
        'Assign an enabled, deployed Node.js Function to every operation ID in this contract. New providers are enabled by default. Supply an existing provider ID to update its mappings while keeping its enabled status.',
      group: 'Sections',
      consoleOnly: true,
      parameters: [sectionId, contractId],
      body: requestBody(
        {
          name: { type: 'string', example: 'IP lookup' },
          timeoutSeconds: {
            type: 'integer',
            minimum: 0,
            maximum: 24,
            example: 0,
            description:
              'Use 1–24 seconds to shorten the wait, or 0 to inherit the Function and request limits. Omit on edit to retain the current value.',
          },
          bindings: {
            type: 'object',
            example: { 'operation-id': 'node-function-id' },
          },
          providerId: {
            type: 'string',
            description: 'Provider ID for an update.',
          },
        },
        ['name', 'bindings'],
      ),
    }),
  },
  [contractPath + '/{contractId}/providers/{providerId}']: {
    delete: method({
      name: 'deleteContractProvider',
      summary: 'Delete a contract provider',
      description:
        'Removes the provider, its operation mappings, and its performance history. The linked Functions are kept.',
      group: 'Sections',
      consoleOnly: true,
      noContent: true,
      parameters: [sectionId, contractId, contractProviderId],
    }),
  },
  [contractPath + '/{contractId}/providers/{providerId}/status']: {
    patch: method({
      name: 'updateExternalContractProviderStatus',
      summary: 'Pause or resume a contract provider',
      description:
        'Send enabled=false to stop new operation calls through this provider, or true to resume. Existing calls may finish. Mappings, Functions and performance history are preserved. Returns the provider with its current enabled flag.',
      group: 'Sections',
      consoleOnly: true,
      parameters: [sectionId, contractId, contractProviderId],
      body: requestBody({ enabled: { type: 'boolean', example: false } }, [
        'enabled',
      ]),
    }),
  },
  [contractPath + '/{contractId}/providers/{providerId}/metrics']: {
    get: method({
      name: 'getContractProviderMetrics',
      summary: 'Read provider performance for an operation',
      description:
        'Returns request counts, provider latency, and the ten most recent runs. Each run contains timing, result count, status and correlation ID, plus a safe error category when applicable. Measurements start when performance tracking is enabled.',
      group: 'Sections',
      consoleOnly: true,
      parameters: [
        sectionId,
        contractId,
        contractProviderId,
        { ...sectionOperationId, in: 'query' },
      ],
    }),
  },
  [contractPath + '/{contractId}/operations/{operationId}/{environment}']: {
    post: method({
      name: 'executeSectionContractOperation',
      summary: 'Execute a Node.js contract operation',
      description:
        'Runs the selected provider and validates the input and each item in the returned data array. Use the environment of the section. Test requires a project owner or administrator in admin mode. The caller needs execute access to the mapped function. For an IP contract using IPWhois Free, use an empty input object for get-ip and pass a public IPv4 or IPv6 address in input.ip for get-ip-country and get-ip-isp.',
      group: 'Sections',
      execution: true,
      describeStreaming: false,
      parameters: [
        sectionId,
        contractId,
        sectionOperationId,
        { ...environment, description: 'The environment of the section.' },
      ],
      body: requestBody(
        {
          providerId: { type: 'string', example: 'provider-id' },
          input: { type: 'object', example: {} },
          offerId: {
            type: 'string',
            description: 'Optional reference passed to the function.',
          },
        },
        ['providerId'],
      ),
    }),
  },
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
        'Creates or updates an endpoint. Supply `parentId` when creating an operation under an existing main service. Its parent stays fixed after creation. Use `createOnly` to refuse overwriting an existing endpoint. Test and Production may use distinct provider functions and filters. Set `inputSchema` to validate request parameters and `resultSchema` to validate each final item. An optional `providerSchema` validates results before the filter. Use `resultSchema["x-operations"]` to map a returned string field to a related operation in the Console results. Set `contract.mode` to `stream` or `direct` to enable contract execution. Use `providerOptions` in each profile to configure adapter IDs, enablement, priority, and per-provider timeout. Use `providerOptions[functionId].settings` for a non-secret JSON object sent only to that adapter as `providerSettings`. The setting belongs to the saved Test or Production profile.',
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
        'Runs one operation under a main service. The main service does not run as part of this request. Use the operation’s own input fields.\n\n' +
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
}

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
