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
    description: 'Enable to expose to signed-in users of the project.',
  },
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
      'Requires an owner or administrator Console session. Use Build → Remote config. The Console can transfer matching keys as JSON, creating only missing settings in a disabled state. Changes apply on the next fetch. Never store API keys, passwords or private data.',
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
            required: Object.keys(properties),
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
          'Publish app settings and feature flags for signed-in users.',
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
            'Use a signed-in project user session to fetch enabled keys. Read the typed values from the values object, for example {"values":{"welcome_banner":"Welcome!","new_checkout":true}}. Keep a local default for missing keys. The optional App announcement editor writes app_announcement as JSON. Its UTC dates control display in the browser example. Once enabled, its data is readable even outside that window. Do not use feature flags to enforce access permissions.',
          responses: {
            200: {
              description: 'Enabled values with their original data types.',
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
      '/remote-config/entries': {
        get: admin(
          'listRemoteConfigEntries',
          'List settings and their revisions',
        ),
        post: admin(
          'createRemoteConfigEntry',
          'Create a setting',
          false,
          { key, ...fields },
          201,
        ),
      },
      '/remote-config/entries/{key}': {
        put: admin(
          'updateRemoteConfigEntry',
          'Update or toggle a setting',
          true,
          { ...fields, revision },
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
