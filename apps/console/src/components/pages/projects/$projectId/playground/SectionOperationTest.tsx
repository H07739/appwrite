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
  resultSchema,
}: {
  projectId: string
  path: string
  providers: { id: string; name: string }[]
  inputSchema: InputSchema
  flightSearch: boolean
  resultSchema: ResultSchema
}) {
  const t = useT()
  const [selection, setSelection] = useState('')
  const providerId = providers.some(({ id }) => id === selection)
    ? selection
    : providers[0]?.id
  const test = useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string
      input: object
    }): Promise<TestResponse> => {
      const client = sdk.forProject(projectId).project.client
      return client.call(
        'post',
        new URL(client.config.endpoint + path),
        {
          'content-type': 'application/json',
        },
        { providerId: id, input },
      )
    },
  })

  if (!providerId) {
    return (
      <p
        role="status"
        className="rounded-lg border border-border p-3 text-sm text-muted-foreground"
      >
        {t(
          'Add a provider that implements every contract operation before running a test.',
        )}
      </p>
    )
  }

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
