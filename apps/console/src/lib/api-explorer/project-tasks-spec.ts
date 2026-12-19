import type {
  OpenApiOperation,
  OpenApiParameter,
  OpenApiSchema,
  OpenApiSpec,
} from './types'

export const PROJECT_TASKS_API_ID = 'project-tasks'

const taskId: OpenApiParameter = {
  name: 'taskId',
  in: 'path',
  required: true,
  schema: { type: 'string', example: 'task-id' },
}
const revision: OpenApiSchema = {
  type: 'integer',
  minimum: 1,
  example: 1,
  description: 'Use the revision from the latest list or save response.',
}

const fields: Record<string, OpenApiSchema> = {
  title: {
    type: 'string',
    example: 'Review release',
    description: 'Up to 128 characters.',
  },
  description: {
    type: 'string',
    example: 'Check the mobile layout.',
    description: 'Up to 2,000 characters.',
  },
  status: { type: 'string', enum: ['todo', 'doing', 'done'], default: 'todo' },
  priority: {
    type: 'string',
    enum: ['low', 'normal', 'high'],
    default: 'normal',
  },
  dueDate: {
    type: 'string',
    example: '',
    description: 'YYYY-MM-DD or an empty string for no deadline.',
  },
}

function taskBody(edit: boolean) {
  const properties = edit ? { ...fields, revision } : fields
  return {
    required: true,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          required: edit ? Object.keys(properties) : ['title'],
          properties,
        },
      },
    },
  }
}

function taskMethod(
  name: string,
  summary: string,
  description: string,
  status: number,
  parameters: OpenApiParameter[] = [],
): OpenApiOperation {
  return {
    operationId: name,
    tags: [PROJECT_TASKS_API_ID],
    summary,
    description:
      description +
      ' Use Build → Project tasks with a project owner or administrator Console session and X-Appwrite-Mode: admin.',
    parameters: [
      ...parameters,
      {
        name: 'X-Appwrite-Mode',
        in: 'header',
        required: true,
        schema: { type: 'string', enum: ['admin'] },
      },
    ],
    responses: {
      [status]: { description: summary },
      ...(parameters.length
        ? {
            409: {
              description:
                'The task changed. Reload before saving or deleting.',
            },
          }
        : {}),
    },
    'x-appwrite': {
      method: name,
      group: 'Project tasks',
      documentationOnly: true,
      auth: { Admin: [] },
      platforms: ['server'],
    },
  }
}

export function addProjectTasksToSpec(spec: OpenApiSpec): OpenApiSpec {
  return {
    ...spec,
    tags: [
      ...(spec.tags?.filter(({ name }) => name !== PROJECT_TASKS_API_ID) ?? []),
      {
        name: PROJECT_TASKS_API_ID,
        description: 'Organize work on the shared project board.',
      },
    ],
    paths: {
      ...spec.paths,
      '/project-tasks': {
        get: taskMethod(
          'listProjectTasks',
          'List project tasks',
          'Read tasks with their IDs, status, priority, deadline, author, last editor, timestamps and revision.',
          200,
        ),
        post: {
          ...taskMethod(
            'createProjectTask',
            'Create a project task',
            'Create a task with a title and optional details. Duplicate task in the Console copies the title, description and priority into a new draft with no due date and status todo. Review the draft and save to create the task.',
            201,
          ),
          requestBody: taskBody(false),
        },
      },
      '/project-tasks/{taskId}': {
        put: {
          ...taskMethod(
            'updateProjectTask',
            'Update a project task',
            'Send the complete task fields with the latest revision to prevent overwriting another edit.',
            200,
            [taskId],
          ),
          requestBody: taskBody(true),
        },
        delete: {
          ...taskMethod(
            'deleteProjectTask',
            'Delete a project task',
            'Permanently delete a task at its current revision.',
            204,
            [taskId],
          ),
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['revision'],
                  properties: { revision },
                },
              },
            },
          },
        },
      },
    },
  }
}
