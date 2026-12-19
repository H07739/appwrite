import type { OpenApiOperation, OpenApiSpec } from './types'

export const VISITOR_MAP_API_ID = 'visitor-map'

const record: OpenApiOperation = {
  operationId: 'recordWebsiteVisit',
  summary: 'Record website visit activity',
  description:
    'Register the website as a Web platform and install the snippet from Build → Visitor map. Send the project ID and a random 32-character hexadecimal visit ID. The browser sends a heartbeat every 15 seconds while visible. Appwrite obtains the address from the request and looks up the approximate country locally.',
  tags: [VISITOR_MAP_API_ID],
  requestBody: {
    required: true,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          required: ['visitId', 'visible'],
          properties: {
            visitId: {
              type: 'string',
              description:
                'A new random 32-character hexadecimal ID for each visit.',
            },
            visible: {
              type: 'boolean',
              description: 'Whether the page is visible.',
            },
          },
        },
      },
    },
  },
  responses: { 204: { description: 'Activity recorded' } },
  'x-appwrite': {
    group: 'Website tracking',
    method: 'recordWebsiteVisit',
    documentationOnly: true,
    auth: { Project: [] },
    platforms: ['client', 'server'],
  },
}

const list: OpenApiOperation = {
  operationId: 'listWebsiteVisits',
  summary: 'List recent website visits',
  description:
    'Returns the most recent 2,000 visits from the last 24 hours, with IP address, approximate country, website host, last activity and seconds on visible pages. Requires a project owner or administrator’s Console session. The Visitor map filters this list by host, country and activity. IP masking is a display and CSV export option in the Console. The authorized API response still contains IP addresses.',
  tags: [VISITOR_MAP_API_ID],
  parameters: [
    {
      name: 'X-Appwrite-Mode',
      in: 'header',
      required: true,
      schema: { type: 'string', enum: ['admin'] },
    },
  ],
  responses: { 200: { description: 'Recent visits and their activity' } },
  'x-appwrite': {
    group: 'Website tracking',
    method: 'listWebsiteVisits',
    documentationOnly: true,
    auth: { Admin: [] },
    platforms: ['client', 'server'],
  },
}

export function addVisitorMapToSpec(spec: OpenApiSpec): OpenApiSpec {
  return {
    ...spec,
    tags: [
      ...(spec.tags?.filter((tag) => tag.name !== VISITOR_MAP_API_ID) ?? []),
      {
        name: VISITOR_MAP_API_ID,
        description: 'Track and review website visits.',
      },
    ],
    paths: {
      ...spec.paths,
      '/visitor-map/visits': { get: list, post: record },
    },
  }
}
