import type { OpenApiOperation, OpenApiSpec } from './types'

export const GITHUB_SETUP_API_ID = 'github-setup'

const shared = {
  tags: [GITHUB_SETUP_API_ID],
  parameters: [
    {
      name: 'X-Appwrite-Mode',
      in: 'header' as const,
      required: true,
      schema: { type: 'string', enum: ['admin'] },
    },
  ],
}

const status: OpenApiOperation = {
  ...shared,
  operationId: 'getVCSGitHubSetup',
  summary: 'Get GitHub setup status',
  description:
    'Shows whether GitHub has been configured and whether the signed-in Console user can set it up. Requires a project Console session.',
  responses: { 200: { description: 'Setup status and HTTPS readiness' } },
  'x-appwrite': {
    group: 'GitHub setup',
    documentationOnly: true,
    auth: { Admin: [] },
    platforms: ['client', 'server'],
  },
}

const start: OpenApiOperation = {
  ...shared,
  operationId: 'startVCSGitHubSetup',
  summary: 'Prepare GitHub App registration',
  description:
    'Use the GitHub setup card in Project Settings to register an App for a self-hosted server. The Console submits the returned manifest and state to GitHub. GitHub redirects to Appwrite, which validates the setup attempt and stores the credentials server-side. The server administrator then installs the App and selects repositories on GitHub.',
  responses: { 200: { description: 'Manifest and signed registration state' } },
  'x-appwrite': {
    group: 'GitHub setup',
    documentationOnly: true,
    auth: { Admin: [] },
    platforms: ['client', 'server'],
  },
}

export function addGitHubSetupToSpec(spec: OpenApiSpec): OpenApiSpec {
  return {
    ...spec,
    tags: [
      ...(spec.tags?.filter(({ name }) => name !== GITHUB_SETUP_API_ID) ?? []),
      {
        name: GITHUB_SETUP_API_ID,
        description: 'Set up the GitHub App for self-hosted deployments.',
      },
    ],
    paths: {
      ...spec.paths,
      '/vcs/github/setup': { get: status, post: start },
    },
  }
}
