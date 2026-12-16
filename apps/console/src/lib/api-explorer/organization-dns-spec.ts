import type { OpenApiOperation, OpenApiSpec } from './types'

export const ORGANIZATION_DNS_API_ID = 'organization-dns'

const shared = {
  tags: [ORGANIZATION_DNS_API_ID],
  'x-appwrite': {
    group: 'DNS records',
    documentationOnly: true,
    auth: { ConsoleSession: [] },
    platforms: ['client', 'server'],
  },
} satisfies Partial<OpenApiOperation>

const teamId = {
  name: 'teamId',
  in: 'path' as const,
  required: true,
  schema: { type: 'string' },
}

export function addOrganizationDnsToSpec(spec: OpenApiSpec): OpenApiSpec {
  return {
    ...spec,
    tags: [
      ...(spec.tags?.filter(({ name }) => name !== ORGANIZATION_DNS_API_ID) ??
        []),
      {
        name: ORGANIZATION_DNS_API_ID,
        description:
          'Manage a connected DNS zone as an organization owner in the self-hosted Console.',
      },
    ],
    paths: {
      ...spec.paths,
      '/teams/{teamId}/domain/dns/connection': {
        get: {
          ...shared,
          operationId: 'getOrganizationDnsConnection',
          summary: 'Get the Spaceship connection status',
          description:
            'Returns the organization domain and connection status for an organization owner. Use Organization → Domains to run this request.',
          parameters: [teamId],
          responses: { 200: { description: 'Connection status' } },
        },
        patch: {
          ...shared,
          operationId: 'updateOrganizationDnsConnection',
          summary: 'Connect or disconnect Spaceship',
          description:
            'Verifies read access before securely storing the supplied credentials. Disconnecting removes the saved connection. Use Organization → Domains to run this request with your Console session.',
          parameters: [teamId],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['operation'],
                  properties: {
                    operation: {
                      type: 'string',
                      enum: ['connect', 'disconnect'],
                    },
                    zone: {
                      type: 'string',
                      description:
                        'Saved organization domain. Required to connect.',
                    },
                    key: {
                      type: 'string',
                      description: 'Spaceship API key. Required to connect.',
                    },
                    secret: {
                      type: 'string',
                      description: 'Spaceship API secret. Required to connect.',
                    },
                  },
                },
              },
            },
          },
          responses: { 204: { description: 'Connection updated' } },
        },
      },
      '/teams/{teamId}/domain/dns': {
        get: {
          ...shared,
          operationId: 'getOrganizationDnsRecords',
          summary: 'List organization DNS records',
          description:
            'Lists a page of records using an organization owner session with X-Appwrite-Project set to console. Use Organization → Domains to execute this request.',
          parameters: [
            teamId,
            {
              name: 'offset',
              in: 'query',
              schema: { type: 'integer', minimum: 0, default: 0 },
            },
          ],
          responses: {
            200: {
              description: 'DNS records, pagination and the connection status',
            },
          },
        },
        patch: {
          ...shared,
          operationId: 'updateOrganizationDnsRecord',
          summary: 'Save, replace or delete a DNS record',
          description:
            'Requires an organization owner session with X-Appwrite-Project set to console. Replacement saves the new record first and removes the old value if it differs. Use Organization → Domains to execute this request.',
          parameters: [teamId],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['operation', 'record'],
                  properties: {
                    operation: {
                      type: 'string',
                      enum: ['save', 'replace', 'delete'],
                    },
                    record: {
                      type: 'object',
                      example: {
                        type: 'A',
                        name: 'web',
                        address: '192.0.2.10',
                        ttl: 3600,
                      },
                    },
                    previous: {
                      type: 'object',
                      description: 'The original record. Required for replace.',
                    },
                  },
                },
              },
            },
          },
          responses: { 204: { description: 'DNS record updated' } },
        },
      },
    },
  }
}
