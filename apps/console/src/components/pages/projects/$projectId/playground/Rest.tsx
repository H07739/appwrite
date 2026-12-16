import { useCallback } from 'react'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { skipToken, useQuery } from '@tanstack/react-query'
import { ApiExplorer } from '@/components/global/api-explorer'
import { useProject } from '@/lib/react-query/hooks'
import { getProjectApiEndpoint, sdk } from '@/lib/appwrite/sdk'
import {
  isProjectExternalOperation,
  type ExternalServiceDocumentation,
} from '@/lib/api-explorer/project-external-services'
import { useT } from '@/lib/i18n/translate'

export function Rest() {
  const { projectId } = useParams({ strict: false })
  const search = useSearch({ strict: false }) as {
    service?: string
    operation?: string
  }
  const navigate = useNavigate()
  const t = useT()
  useProject(projectId)
  const { data, isPending } = useQuery<{
    endpoints: ExternalServiceDocumentation[]
  }>({
    queryKey: ['project', projectId, 'external-services'],
    queryFn: projectId
      ? () => {
          const client = sdk.forProject(projectId).project.client
          return client.call(
            'get',
            new URL(client.config.endpoint + '/external-services'),
          )
        }
      : skipToken,
  })

  const handleSelectionChange = useCallback(
    ({
      serviceId,
      operationId,
    }: {
      serviceId: string
      operationId: string
    }) => {
      if (search.service === serviceId && search.operation === operationId) {
        return
      }
      if (!projectId) return
      navigate({
        to: '/projects/$projectId/playground',
        params: { projectId },
        search: { service: serviceId, operation: operationId },
        replace: true,
      })
    },
    [navigate, projectId, search.operation, search.service],
  )

  if (!projectId) return null

  if (isPending && isProjectExternalOperation(search.operation)) {
    return (
      <p role="status" className="p-4 text-sm text-muted-foreground">
        {t('Loading…')}
      </p>
    )
  }

  const endpoint = getProjectApiEndpoint(projectId)

  return (
    <ApiExplorer
      config={{
        endpoint,
        projectId,
        platform: 'server',
      }}
      initialServiceId={search.service}
      initialOperationId={search.operation}
      externalServiceDocumentation={data?.endpoints}
      onSelectionChange={handleSelectionChange}
      className="min-h-0 flex-1"
    />
  )
}
