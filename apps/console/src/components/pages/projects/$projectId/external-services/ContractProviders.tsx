import { useId, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useT } from '@/lib/i18n/translate'
import { fetchProjectFunctions } from '@/lib/react-query/hooks/functions'
import { getErrorMessage } from '@/lib/utils/error-formatting'

import {
  ContractProviderMetrics,
  type ProviderMetrics,
} from './ContractProviderMetrics'
import type { Operation } from './Contracts'
import { findAirportLookupOperation } from './AirportTestPicker'
import { ExternalServiceTestPanel } from './ExternalServiceTestPanel'
import type { TestResponse } from './ExternalServiceTestResult'

export type ContractProvider = {
  id: string
  name: string
  bindings: Record<string, string>
  enabled?: boolean
  timeoutSeconds?: number
}

type ProviderDraft = Omit<ContractProvider, 'timeoutSeconds'> & {
  timeoutSeconds: string
}

const maxTimeoutSeconds = 24

export function ContractProviders({
  projectId,
  operations,
  providers,
  environment,
  execute,
  save,
  setEnabled,
  remove,
  readMetrics,
  metricsKey,
}: {
  projectId: string
  operations: Operation[]
  providers: ContractProvider[]
  environment: 'test' | 'production'
  execute: (
    providerId: string,
    operationId: string,
    input: object,
  ) => Promise<TestResponse>
  save: (
    provider: Pick<ContractProvider, 'name' | 'bindings'> & {
      timeoutSeconds: number
    },
    id?: string,
  ) => Promise<void>
  setEnabled: (id: string, enabled: boolean) => Promise<void>
  remove: (id: string) => Promise<void>
  readMetrics: (
    providerId: string,
    operationId: string,
  ) => Promise<ProviderMetrics>
  metricsKey: readonly string[]
}) {
  const t = useT()
  const timeoutHelpId = useId()
  const [testingProvider, setTestingProvider] = useState<string>()
  const [analyzingProvider, setAnalyzingProvider] = useState<string>()
  const [deleting, setDeleting] = useState<ContractProvider>()
  const status = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      setEnabled(id, enabled),
    onSuccess: (_, { id, enabled }) => {
      if (!enabled) {
        setTestingProvider((current) => (current === id ? undefined : current))
      }
    },
  })
  const deletion = useMutation({
    mutationFn: (id: string) => remove(id),
    onSuccess: (_, id) => {
      setTestingProvider((current) => (current === id ? undefined : current))
      setAnalyzingProvider((current) => (current === id ? undefined : current))
      setDeleting(undefined)
    },
  })
  const [draft, setDraft] = useState<ProviderDraft>()
  const functions = useQuery({
    queryKey: ['functions', 'project', projectId, 'contract-provider-choices'],
    enabled: Boolean(draft),
    queryFn: async () => {
      const pageSize = 100
      const first = await fetchProjectFunctions(projectId, 0, pageSize)
      const all = first.functions.slice()
      for (let page = 1; page * pageSize < first.total; page++) {
        const next = await fetchProjectFunctions(projectId, page, pageSize)
        all.push(...next.functions)
      }
      return all.filter(
        (fn) =>
          fn.enabled &&
          fn.deploymentId &&
          /^(node|python|go)-/.test(fn.runtime),
      )
    },
  })
  const choices = functions.data ?? []
  const mutation = useMutation({
    mutationFn: ({ id, name, bindings, timeoutSeconds }: ProviderDraft) =>
      save(
        {
          name: name.trim(),
          timeoutSeconds: Number(timeoutSeconds),
          bindings: Object.fromEntries(
            operations.map(({ id }) => [id, bindings[id]]),
          ),
        },
        id || undefined,
      ),
    onSuccess: () => setDraft(undefined),
  })
  const timeoutSeconds = Number(draft?.timeoutSeconds)
  const complete =
    Boolean(draft?.name.trim()) &&
    Boolean(draft?.timeoutSeconds) &&
    Number.isInteger(timeoutSeconds) &&
    timeoutSeconds >= 0 &&
    timeoutSeconds <= maxTimeoutSeconds &&
    operations.length > 0 &&
    operations.every(({ id }) =>
      choices.some((fn) => fn.$id === draft?.bindings[id]),
    )

  return (
    <section
      className="space-y-4 rounded-xl border border-border p-4"
      aria-label={t('Contract providers')}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">{t('Contract providers')}</h3>
        {!draft && (
          <Button
            type="button"
            variant="outline"
            disabled={!operations.length}
            onClick={() => {
              mutation.reset()
              setDraft({
                id: '',
                name: '',
                bindings: {},
                timeoutSeconds: '0',
              })
            }}
          >
            {t('Add contract provider')}
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {t(
          operations.length
            ? 'Assign a deployed Node.js, Python, or Go function to each operation.'
            : 'Add an operation before adding a provider.',
        )}
      </p>
      {draft && (
        <form
          className="grid gap-4 rounded-lg border border-border p-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (complete && !mutation.isPending) mutation.mutate(draft)
          }}
        >
          <fieldset
            disabled={mutation.isPending}
            className="grid min-w-0 gap-3"
          >
            <label className="grid gap-2">
              {t('Contract provider name')}
              <Input
                autoFocus
                required
                maxLength={128}
                value={draft.name}
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
              />
            </label>
            <label className="grid gap-2">
              {t('Provider timeout in seconds')}
              <Input
                type="number"
                required
                min={0}
                max={maxTimeoutSeconds}
                step={1}
                aria-describedby={timeoutHelpId}
                value={draft.timeoutSeconds}
                onInput={(event) =>
                  setDraft({
                    ...draft,
                    timeoutSeconds: event.currentTarget.value,
                  })
                }
              />
            </label>
            <p id={timeoutHelpId} className="text-sm text-muted-foreground">
              {t(
                'Use 0 to inherit the default timeout. Enter 1–24 to set a timeout for this provider.',
              )}
            </p>
            {functions.isSuccess && !choices.length && (
              <p role="status" className="text-sm text-muted-foreground">
                {t(
                  'Deploy a Node.js, Python, or Go function to make it available here.',
                )}
              </p>
            )}
            {operations.map((operation) => (
              <label
                key={operation.id}
                className="grid min-w-0 gap-2 rounded-lg bg-muted p-3"
              >
                <span className="break-all text-sm font-medium">
                  <bdi>{operation.name}</bdi>
                </span>
                <select
                  required
                  disabled={functions.isPending}
                  className="min-h-10 w-full min-w-0 rounded-md border border-border bg-background px-3 text-sm"
                  value={draft.bindings[operation.id] ?? ''}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      bindings: {
                        ...draft.bindings,
                        [operation.id]: event.target.value,
                      },
                    })
                  }
                >
                  <option value="">{t('Choose a provider function')}</option>
                  {choices.map((fn) => (
                    <option key={fn.$id} value={fn.$id}>
                      {fn.name} · {fn.runtime}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </fieldset>
          {(mutation.error || functions.error) && (
            <p role="alert" className="text-sm text-destructive">
              {getErrorMessage(mutation.error ?? functions.error)}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!complete || mutation.isPending}>
              {t('Save contract provider')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => setDraft(undefined)}
            >
              {t('Cancel')}
            </Button>
          </div>
        </form>
      )}
      {!providers.length && !draft && (
        <p className="text-sm text-muted-foreground">
          {t('No contract providers yet')}
        </p>
      )}
      {providers.map((provider) => {
        const incomplete = operations.some(({ id }) => !provider.bindings[id])
        const paused = provider.enabled === false
        const changingStatus =
          status.isPending && status.variables?.id === provider.id
        return (
          <div
            key={provider.id}
            className="space-y-3 rounded-lg border border-border p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="grid min-w-0 gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <bdi className="break-all font-medium">{provider.name}</bdi>
                  <Badge variant={paused ? 'inactive' : 'active'} role="status">
                    {paused ? t('Paused') : t('Active')}
                  </Badge>
                  <Badge variant="outline">
                    {provider.timeoutSeconds
                      ? t('{seconds} s timeout').replace(
                          '{seconds}',
                          String(provider.timeoutSeconds),
                        )
                      : t('Default timeout')}
                  </Badge>
                </div>
                <code
                  dir="ltr"
                  className="break-all text-start text-xs text-muted-foreground"
                >
                  {provider.id}
                </code>
                {incomplete && (
                  <span className="text-sm text-destructive">
                    {t('This provider needs a function for a new operation.')}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={
                    Boolean(draft) ||
                    incomplete ||
                    !operations.length ||
                    paused ||
                    changingStatus
                  }
                  aria-expanded={testingProvider === provider.id}
                  onClick={() =>
                    setTestingProvider(
                      testingProvider === provider.id ? undefined : provider.id,
                    )
                  }
                >
                  {t('Test provider operation')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={Boolean(draft) || changingStatus}
                  onClick={() => {
                    mutation.reset()
                    setTestingProvider(undefined)
                    setDraft({
                      ...provider,
                      timeoutSeconds: String(provider.timeoutSeconds ?? 0),
                    })
                  }}
                >
                  {t('Edit contract provider')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={
                    Boolean(draft) || Boolean(deleting) || status.isPending
                  }
                  onClick={() =>
                    status.mutate({ id: provider.id, enabled: paused })
                  }
                >
                  {paused ? t('Resume provider') : t('Pause provider')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-expanded={analyzingProvider === provider.id}
                  onClick={() =>
                    setAnalyzingProvider(
                      analyzingProvider === provider.id
                        ? undefined
                        : provider.id,
                    )
                  }
                >
                  {t('Provider performance')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={Boolean(draft) || changingStatus}
                  onClick={() => {
                    deletion.reset()
                    setDeleting(provider)
                  }}
                >
                  {t('Delete provider')}
                </Button>
              </div>
            </div>
            {status.isError && status.variables?.id === provider.id && (
              <p role="alert" className="text-sm text-destructive">
                {getErrorMessage(
                  status.error,
                  t('Could not update provider status.'),
                )}
              </p>
            )}
            {analyzingProvider === provider.id && (
              <ContractProviderMetrics
                operations={operations.filter(({ id }) =>
                  Boolean(provider.bindings[id]),
                )}
                queryKey={[...metricsKey, provider.id]}
                read={(id) => readMetrics(provider.id, id)}
              />
            )}
            {testingProvider === provider.id &&
              !incomplete &&
              !paused &&
              operations.length > 0 && (
                <ProviderTest
                  operations={operations}
                  environment={environment}
                  disabled={changingStatus}
                  execute={(operationId, input) =>
                    execute(provider.id, operationId, input)
                  }
                />
              )}
          </div>
        )
      })}
      <AlertDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open && !deletion.isPending) setDeleting(undefined)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Delete provider')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'This removes the provider, its operation mappings, and its performance history. The linked Functions are kept.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="break-all text-sm font-medium">
            <bdi>{deleting?.name}</bdi>
          </p>
          {deletion.error && (
            <p role="alert" className="text-sm text-destructive">
              {getErrorMessage(deletion.error)}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletion.isPending}>
              {t('Cancel')}
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={deletion.isPending}
              onClick={() => {
                if (deleting) deletion.mutate(deleting.id)
              }}
            >
              {t('Delete provider')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

function ProviderTest({
  operations,
  environment,
  disabled,
  execute,
}: {
  operations: Operation[]
  environment: 'test' | 'production'
  disabled: boolean
  execute: (operationId: string, input: object) => Promise<TestResponse>
}) {
  const t = useT()
  const [selected, setSelected] = useState('')
  const operation = operations.find(({ id }) => id === selected)
  const airportLookup =
    !disabled && environment === 'test' && operation?.name === 'search-flights'
      ? findAirportLookupOperation(operations)
      : undefined
  const test = useMutation({
    mutationFn: ({ id, input }: { id: string; input: object }) =>
      execute(id, input),
  })

  return (
    <div className="space-y-3">
      {environment === 'production' && (
        <p role="note" className="text-sm text-muted-foreground">
          {t(
            'This test runs the real operation in Production and can change live data.',
          )}
        </p>
      )}
      <label className="grid gap-2 text-sm font-medium">
        {t('Operation to test')}
        <select
          className="min-h-10 w-full min-w-0 rounded-md border border-border bg-background px-3"
          value={selected}
          disabled={disabled || test.isPending}
          onChange={(event) => {
            test.reset()
            setSelected(event.target.value)
          }}
        >
          <option value="">{t('Choose an operation')}</option>
          {operations.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {operation && (
        <ExternalServiceTestPanel
          key={operation.id}
          schema={operation.inputSchema}
          flightSearch={operation.name === 'search-flights'}
          lookupAirport={
            airportLookup
              ? (query) => execute(airportLookup.id, { query })
              : undefined
          }
          resultSchema={operation.resultSchema}
          disabled={disabled || test.isPending}
          testing={test.isPending}
          error={test.error}
          result={test.data}
          onTest={(input) => {
            if (!disabled) test.mutate({ id: operation.id, input })
          }}
        />
      )}
    </div>
  )
}
