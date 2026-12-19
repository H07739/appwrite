import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { sdk } from '@/lib/appwrite/sdk'
import { useT } from '@/lib/i18n/translate'
import {
  ExternalServiceTestPanel,
  type InputSchema,
} from '../external-services/ExternalServiceTestPanel'
import type {
  ResultSchema,
  TestResponse,
} from '../external-services/ExternalServiceTestResult'

export function SectionOperationTest({
  projectId,
  path,
  providers,
  inputSchema,
  flightSearch,
  airportLookup,
  resultSchema,
}: {
  projectId: string
  path: string
  providers: { id: string; name: string }[]
  inputSchema: InputSchema
  flightSearch: boolean
  airportLookup?: { sectionId: string; contractId: string; operationId: string }
  resultSchema: ResultSchema
}) {
  const t = useT()
  const [selection, setSelection] = useState('')
  const providerId = providers.some(({ id }) => id === selection)
    ? selection
    : providers[0]?.id
  function executeTest(
    operationPath: string,
    id: string,
    input: object,
  ): Promise<TestResponse> {
    const client = sdk.forProject(projectId).project.client
    return client.call(
      'post',
      new URL(client.config.endpoint + operationPath),
      { 'content-type': 'application/json' },
      { providerId: id, input },
    )
  }
  const test = useMutation({
    mutationFn: ({ id, input }: { id: string; input: object }) =>
      executeTest(path, id, input),
  })

  if (!providerId) {
    return (
      <p
        role="status"
        className="rounded-lg border border-border p-3 text-sm text-muted-foreground"
      >
        {t(
          'Enable a provider and map every contract operation before running a test.',
        )}
      </p>
    )
  }

  const airportPath =
    airportLookup &&
    '/external-service-sections/' +
      encodeURIComponent(airportLookup.sectionId) +
      '/contracts/' +
      encodeURIComponent(airportLookup.contractId) +
      '/operations/' +
      encodeURIComponent(airportLookup.operationId) +
      '/test'

  return (
    <div className="space-y-3">
      <label className="grid gap-2 text-sm font-medium">
        {t('Provider to test')}
        <select
          className="min-h-10 w-full min-w-0 rounded-md border border-border bg-background px-3"
          value={providerId}
          disabled={test.isPending}
          onChange={(event) => {
            test.reset()
            setSelection(event.target.value)
          }}
        >
          {providers.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <ExternalServiceTestPanel
        key={providerId}
        schema={inputSchema}
        flightSearch={flightSearch}
        lookupAirport={
          airportPath
            ? (query) => executeTest(airportPath, providerId, { query })
            : undefined
        }
        resultSchema={resultSchema}
        disabled={test.isPending}
        testing={test.isPending}
        error={test.variables?.id === providerId ? test.error : null}
        result={test.variables?.id === providerId ? test.data : undefined}
        onTest={(input) => test.mutate({ id: providerId, input })}
      />
    </div>
  )
}
