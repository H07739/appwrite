import type {
  OpenApiOperation,
  OpenApiSchema,
  OpenApiSpec,
  OpenApiParameter,
} from './types'

export const PROJECT_FEEDBACK_API_ID = 'project-feedback'
const revision: OpenApiSchema = {
  type: 'integer',
  minimum: 1,
  example: 1,
  description: 'Send the latest item revision. Reload on a conflict.',
}
const id: OpenApiParameter = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'string', example: 'feedback-id' },
}

function body(
  properties: Record<string, OpenApiSchema>,
  required = Object.keys(properties),
) {
  return {
    required: true,
    content: {
      'application/json': { schema: { type: 'object', properties, required } },
    },
  }
}

function admin(
  operationId: string,
  summary: string,
  description: string,
  parameters: OpenApiParameter[] = [],
  code = 200,
): OpenApiOperation {
  return {
    operationId,
    summary,
    description:
      description +
      ' Requires an owner or administrator Console session in admin mode.',
    tags: [PROJECT_FEEDBACK_API_ID],
    parameters: [
      {
        name: 'X-Appwrite-Mode',
        in: 'header',
        required: true,
        schema: { type: 'string', enum: ['admin'] },
      },
      ...parameters,
    ],
    responses: {
      [code]: { description: summary },
      409: { description: 'The revision changed. Refresh before retrying.' },
    },
    'x-appwrite': {
      method: operationId,
      group: 'Feedback inbox',
      documentationOnly: true,
      auth: { Admin: [] },
      platforms: ['server'],
    },
  }
}

export function addProjectFeedbackToSpec(spec: OpenApiSpec): OpenApiSpec {
  return {
    ...spec,
    tags: [
      ...(spec.tags?.filter(({ name }) => name !== PROJECT_FEEDBACK_API_ID) ??
        []),
      {
        name: PROJECT_FEEDBACK_API_ID,
        description:
          'Collect ratings from signed-in users and review their comments.',
      },
    ],
    paths: {
      ...spec.paths,
      '/project-feedback': {
        get: admin(
          'listProjectFeedback',
          'List feedback and settings',
          'Read enabled, revision, items and more. Use the last item ID as cursor for the next 50 entries. In the Console, Create task opens a draft for POST /project-tasks. Remove private details before saving. The independent task survives feedback deletion and leaves the review status unchanged.',
          [
            {
              name: 'cursor',
              in: 'query',
              required: false,
              schema: { type: 'string' },
            },
          ],
        ),
        post: {
          operationId: 'submitProjectFeedback',
          tags: [PROJECT_FEEDBACK_API_ID],
          summary: 'Submit a rating and optional comment',
          description:
            'Enable the inbox with PUT /project-feedback/settings as a project administrator. Submit from a signed-in project user session. Anonymous sessions are excluded. Where abuse protection is enabled, the hourly limits are 5 attempts per project user and 50 per project IP. Avoid private information.',
          requestBody: body(
            {
              rating: { type: 'integer', minimum: 1, maximum: 5, example: 5 },
              comment: {
                type: 'string',
                example: 'The new search is helpful.',
                description: 'Optional comment of up to 1,000 characters.',
              },
            },
            ['rating'],
          ),
          responses: {
            201: { description: 'Feedback ID' },
            401: { description: 'Sign in to the project.' },
            403: { description: 'Feedback is disabled.' },
            429: { description: 'Slow down and try again later.' },
          },
          'x-appwrite': {
            method: 'submitProjectFeedback',
            group: 'App users',
            documentationOnly: true,
            auth: { ProjectSession: [] },
            platforms: ['client', 'server'],
          },
        },
      },
      '/project-feedback/settings': {
        put: {
          ...admin(
            'updateProjectFeedbackSettings',
            'Enable or pause feedback',
            'Use the settings revision returned by the list endpoint. Pausing preserves the inbox.',
          ),
          requestBody: body({
            enabled: { type: 'boolean', example: true },
            revision: {
              ...revision,
              minimum: 0,
              example: 0,
              description:
                'Current settings revision. Zero before the first change.',
            },
          }),
        },
      },
      '/project-feedback/{id}': {
        put: {
          ...admin(
            'updateProjectFeedback',
            'Update feedback status',
            'Move an item through review.',
            [id],
          ),
          requestBody: body({
            status: { type: 'string', enum: ['new', 'reviewing', 'resolved'] },
            revision,
          }),
        },
        delete: {
          ...admin(
            'deleteProjectFeedback',
            'Delete feedback',
            'Permanently delete one item.',
            [id],
            204,
          ),
          requestBody: body({ revision }),
        },
      },
    },
  }
}
