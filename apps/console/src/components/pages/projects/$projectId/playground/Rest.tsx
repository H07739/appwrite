import { useCallback } from 'react'
import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { skipToken, useQuery } from '@tanstack/react-query'
import { ApiExplorer } from '@/components/global/api-explorer'
import { useProject } from '@/lib/react-query/hooks'
import { getProjectApiEndpoint, sdk } from '@/lib/appwrite/sdk'
import {
  completeContractProviders,
  currentSection,
  isSectionContractOperation,
  sectionContractDocumentationKey,
  sectionContractOperationId,
  sectionOverviewId,
  type SectionContractDocumentation,
} from '@/lib/api-explorer/project-external-services'
import { EXTERNAL_SERVICES_API_ID } from '@/lib/api-explorer/external-services-spec'
import type { ApiExplorerMethod } from '@/lib/api-explorer/types'
import type { InputSchema } from '../external-services/ExternalServiceTestPanel'
import { findAirportLookupOperation } from '../external-services/AirportTestPicker'
import { SectionOperationTest } from './SectionOperationTest'
import { Button } from '@/components/ui/button'
import { Download } from 'lucide-react'
import { downloadJsonFile } from '@/lib/api-explorer/load-spec'
import { sectionOpenApi } from '@/lib/api-explorer/section-openapi'
import { useT } from '@/lib/i18n/translate'

const emptySections: SectionContractDocumentation[] = []

export function Rest() {
  const { projectId } = useParams({ strict: false })
  const search = useSearch({ strict: false }) as {
    service?: string
    operation?: string
  }
  const navigate = useNavigate()
  const t = useT()
  useProject(projectId)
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

  if (contractDocs.isPending && isSectionContractOperation(search.operation)) {
    return (
      <p role="status" className="p-4 text-sm text-muted-foreground">
        {t('Loading…')}
      </p>
    )
  }

  const endpoint = getProjectApiEndpoint(projectId)

  const sections = contractDocs.data ?? emptySections
  const selectedSection = currentSection(sections, search.operation)

  function renderMethodTest(method: ApiExplorerMethod, testProjectId: string) {
    for (const section of sections) {
      if (section.environment !== 'test') continue
      for (const contract of section.contracts) {
        const operation = contract.operations.find(
          ({ id }) =>
            sectionContractOperationId(id, section.environment) ===
            method.operationId,
        )
        if (!operation) continue
        const airportLookup =
          operation.name === 'search-flights'
            ? findAirportLookupOperation(contract.operations)
            : undefined
        return (
          <SectionOperationTest
            key={method.id}
            projectId={testProjectId}
            path={method.path}
            providers={completeContractProviders(contract)}
            inputSchema={operation.inputSchema as InputSchema}
            flightSearch={operation.name === 'search-flights'}
            airportLookup={
              airportLookup
                ? {
                    sectionId: section.id,
                    contractId: contract.id,
                    operationId: airportLookup.id,
                  }
                : undefined
            }
            resultSchema={operation.resultSchema}
          />
        )
      }
    }
    return null
  }

  return (
    <>
      {contractDocs.isError && (
        <p role="alert" className="px-4 py-2 text-sm text-destructive">
          {t('Could not load the saved contract documentation.')}
        </p>
      )}
      {sections.length > 0 && (
        <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-4 py-2 text-sm">
          <label className="flex min-w-0 flex-wrap items-center gap-2">
            {t('External service sections')}
            <select
              className="min-h-9 max-w-full rounded-md border border-border bg-background px-3"
              value={selectedSection?.id ?? ''}
              onChange={(event) => {
                const section = sections.find(
                  ({ id }) => id === event.target.value,
                )
                if (section)
                  handleSelectionChange({
                    serviceId: EXTERNAL_SERVICES_API_ID,
                    operationId: sectionOverviewId(
                      section.id,
                      section.environment,
                    ),
                  })
              }}
            >
              <option value="">{t('Choose a section')}</option>
              {sections.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {selectedSection?.contracts.some(
            (contract) => contract.operations.length > 0,
          ) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={contractDocs.isFetching || contractDocs.isError}
              onClick={() => {
                const spec = sectionOpenApi(
                  selectedSection,
                  endpoint,
                  projectId,
                )
                downloadJsonFile(
                  JSON.stringify(spec, null, 2),
                  'appwrite-' +
                    selectedSection.id +
                    '-' +
                    selectedSection.environment +
                    '.openapi.json',
                )
              }}
            >
              <Download className="size-4" aria-hidden />
              {t('Export section OpenAPI')}
            </Button>
          )}
        </div>
      )}
      <ApiExplorer
        config={{
          endpoint,
          projectId,
          platform: 'server',
        }}
        initialServiceId={search.service}
        initialOperationId={search.operation}
        sectionContractDocumentation={sections}
        renderMethodTest={(method) => renderMethodTest(method, projectId)}
        onSelectionChange={handleSelectionChange}
        className="min-h-0 flex-1"
      />
    </>
  )
}
