import { useCallback } from 'react'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { skipToken, useQuery } from '@tanstack/react-query'
import { ApiExplorer } from '@/components/global/api-explorer'
import { useProject } from '@/lib/react-query/hooks'
import { getProjectApiEndpoint, sdk } from '@/lib/appwrite/sdk'
import {
  isProjectExternalOperation,
  isSectionContractOperation,
  sectionContractDocumentationKey,
  type ExternalServiceDocumentation,
  type SectionContractDocumentation,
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

  const contractDocs = useQuery({
    queryKey: sectionContractDocumentationKey(projectId),
    queryFn: projectId
      ? async () => {
          const client = sdk.forProject(projectId).project.client
          const path = client.config.endpoint + '/external-service-sections'
          const { sections } = (await client.call('get', new URL(path))) as {
            sections: Omit<SectionContractDocumentation, 'contracts'>[]
          }
          return Promise.all(
            sections.map(
              async (section): Promise<SectionContractDocumentation> => {
                const { contracts } = (await client.call(
                  'get',
                  new URL(
                    path + '/' + encodeURIComponent(section.id) + '/contracts',
                  ),
                )) as Pick<SectionContractDocumentation, 'contracts'>
                return { ...section, contracts }
              },
            ),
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

  const loadingOperation = isSectionContractOperation(search.operation)
    ? contractDocs.isPending
    : isPending
  if (loadingOperation && isProjectExternalOperation(search.operation)) {
    return (
      <p role="status" className="p-4 text-sm text-muted-foreground">
        {t('Loading…')}
      </p>
    )
  }

  const endpoint = getProjectApiEndpoint(projectId)

  return (
    <>
      {contractDocs.isError && (
        <p role="alert" className="px-4 py-2 text-sm text-destructive">
          {t('Could not load the saved contract documentation.')}
        </p>
      )}
      <ApiExplorer
        config={{
          endpoint,
          projectId,
          platform: 'server',
        }}
        initialServiceId={search.service}
        initialOperationId={search.operation}
        externalServiceDocumentation={data?.endpoints}
        sectionContractDocumentation={contractDocs.data}
        onSelectionChange={handleSelectionChange}
        className="min-h-0 flex-1"
      />
    </>
  )
}
