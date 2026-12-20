import type { OpenApiOperation, OpenApiSchema, OpenApiSpec } from './types'

export const REMOTE_CONFIG_API_ID = 'remote-config'
const key: OpenApiSchema = {
  type: 'string',
  example: 'welcome_banner',
  description:
    'Start with a letter, followed by letters, digits or underscores. Maximum 64 characters.',
}
const revision: OpenApiSchema = {
  type: 'integer',
  minimum: 1,
  example: 1,
  description: 'Use the latest revision returned by the server.',
}
const audienceFields: Record<string, OpenApiSchema> = {
  audience: {
    type: 'string',
    enum: ['signed-in', 'guests', 'everyone', 'users', 'teams'],
    description:
      'Defaults to signed-in for new keys. Omit when updating to retain the current audience.',
  },
  audienceIds: {
    type: 'array',
    items: { type: 'string' },
    description:
      'Provide from 1 to 50 user IDs or team IDs for users or teams. A team member must have accepted the invitation.',
  },
}

const fields: Record<string, OpenApiSchema> = {
  type: { type: 'string', enum: ['string', 'number', 'boolean', 'json'] },
  value: {
    type: 'string',
    example: 'Welcome!',
    description:
      'Send as text, even for JSON, booleans and numbers. Never store secrets.',
  },
  enabled: {
    type: 'boolean',
    default: false,
    description: 'Enable to publish to the selected audience.',
  },
}

const refreshIntervalSeconds: OpenApiSchema = {
  type: 'integer',
  minimum: 30,
  maximum: 86400,
  default: 300,
  description:
    'Wait this many seconds after the request finishes before fetching again.',
}

function admin(
  operationId: string,
  summary: string,
  keyed = false,
  properties?: Record<string, OpenApiSchema>,
  status = 200,
): OpenApiOperation {
  const method: OpenApiOperation = {
    operationId,
    summary,
    tags: [REMOTE_CONFIG_API_ID],
    description:
      'Requires an owner or administrator Console session. Use the management operations in this service to list and update settings. Changes apply on the next fetch. Never store API keys, passwords or private data.',
    parameters: [
      {
        name: 'X-Appwrite-Mode',
        in: 'header',
        required: true,
        schema: { type: 'string', enum: ['admin'] },
      },
    ],
    responses: {
      [status]: { description: summary },
      409: {
        description: 'Duplicate key or outdated revision. Reload the entries.',
      },
    },
    'x-appwrite': {
      method: operationId,
      group: 'Manage settings',
      documentationOnly: true,
      auth: { Admin: [] },
      platforms: ['server'],
    },
  }
  if (keyed)
    method.parameters?.push({
      name: 'key',
      in: 'path',
      required: true,
      schema: key,
    })
  if (properties)
    method.requestBody = {
      required: true,
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties,
            required: Object.keys(properties).filter(
              (name) => !(name in audienceFields),
            ),
          },
        },
      },
    }
  return method
}

export function addRemoteConfigToSpec(spec: OpenApiSpec): OpenApiSpec {
  return {
    ...spec,
    tags: [
      ...(spec.tags?.filter(({ name }) => name !== REMOTE_CONFIG_API_ID) ?? []),
      {
        name: REMOTE_CONFIG_API_ID,
        description:
          'Publish app settings to signed-in users, guests, specific users, or confirmed team members.',
      },
    ],
    paths: {
      ...spec.paths,
      '/remote-config': {
        get: {
          operationId: 'getRemoteConfig',
          summary: 'Get enabled app settings',
          tags: [REMOTE_CONFIG_API_ID],
          description:
            'Fetch enabled keys that match the viewer. Guests can fetch guest-only and public keys. Include the project user session to resolve the user and confirmed teams. Apply values and schedule the next request using refreshIntervalSeconds from this response. Start with a request after sign-in and cancel pending refreshes on sign-out. Keep local defaults for missing keys.',
          responses: {
            200: {
              description: 'Enabled values and the server-configured interval.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      values: { type: 'object', additionalProperties: true },
                      refreshIntervalSeconds,
                    },
                    required: ['values', 'refreshIntervalSeconds'],
                  },
                },
              },
            },
            401: { description: 'Sign in to this project first.' },
          },
          'x-appwrite': {
            method: 'getRemoteConfig',
            group: 'App settings',
            documentationOnly: true,
            auth: { ProjectSession: [] },
            platforms: ['client', 'server'],
          },
        },
      },
      '/remote-config/settings': {
        put: admin(
          'updateAppSettingsRefreshInterval',
          'Set app settings refresh interval',
          false,
          {
            refreshIntervalSeconds,
            revision: {
              type: 'integer',
              minimum: 0,
              example: 0,
              description: 'Read settings.revision from the entries list.',
            },
          },
        ),
      },
      '/remote-config/entries': {
        get: admin(
          'listRemoteConfigEntries',
          'List settings and their revisions',
        ),
        post: admin(
          'createRemoteConfigEntry',
          'Create a setting',
          false,
          { key, ...fields, ...audienceFields },
          201,
        ),
      },
      '/remote-config/entries/{key}': {
        put: admin(
          'updateRemoteConfigEntry',
          'Update or toggle a setting',
          true,
          { ...fields, ...audienceFields, revision },
        ),
        delete: admin(
          'deleteRemoteConfigEntry',
          'Delete a setting',
          true,
          { revision },
          204,
        ),
      },
    },
  }
}
