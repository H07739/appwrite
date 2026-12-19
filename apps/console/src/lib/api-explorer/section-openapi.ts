import {
  completeContractProviders,
  sectionContractOperationId,
  sectionOperationDefinition,
  type SectionContractDocumentation,
} from './project-external-services'

export function sectionOpenApi(
  section: SectionContractDocumentation,
  endpoint: string,
  projectId: string,
) {
  const api = new URL(endpoint)
  const test = section.environment === 'test'
  const header = (name: string, value: string) => ({
    name,
    in: 'header',
    required: true,
    schema: { type: 'string', enum: [value], default: value },
  })
  const cookie = {
    type: 'apiKey',
    in: 'cookie',
    name: 'a_session_' + (test ? 'console' : projectId),
  }
  const paths = Object.fromEntries(
    section.contracts.flatMap((contract) => {
      const providers = completeContractProviders(contract)
      return contract.operations.map((operation) => {
        const { path, requestBody, result } = sectionOperationDefinition(
          section,
          contract,
          operation,
          providers,
        )
        return [
          path,
          {
            post: {
              operationId: sectionContractOperationId(
                operation.id,
                section.environment,
              ),
              tags: [contract.name],
              summary: operation.name,
              description: providers.length
                ? test
                  ? 'Requires an owner or administrator Console session.'
                  : 'Requires execute access to the provider Function. Production calls can change live data.'
                : 'No provider currently implements all operations in this contract.',
              parameters: [
                header('X-Appwrite-Project', projectId),
                ...(test ? [header('X-Appwrite-Mode', 'admin')] : []),
              ],
              requestBody,
              responses: {
                200: {
                  description: 'Operation result',
                  content: { 'application/json': { schema: result } },
                },
                400: {
                  description: 'Invalid provider, operation or input data.',
                },
                401: {
                  description: 'Authentication or execution access required.',
                },
              },
            },
          },
        ] as const
      })
    }),
  )
  return {
    openapi: '3.1.0',
    info: {
      title: section.name + ' (' + section.environment + ')',
      version: '1.0.0',
    },
    servers: [{ url: api.origin + api.pathname.replace(/\/$/, '') }],
    components: {
      securitySchemes: test
        ? { ConsoleSession: cookie }
        : {
            ProjectSession: cookie,
            ServerKey: {
              type: 'apiKey',
              in: 'header',
              name: 'X-Appwrite-Key',
              description: 'Server key with executions.write scope.',
            },
          },
    },
    security: test
      ? [{ ConsoleSession: [] }]
      : [{ ProjectSession: [] }, { ServerKey: [] }],
    paths,
  }
}
