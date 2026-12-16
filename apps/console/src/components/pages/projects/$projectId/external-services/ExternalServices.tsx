import { useEffect, useId, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpRight,
  ChartColumn,
  Copy,
  FlaskConical,
  Network,
  Plus,
  Settings2,
  Trash2,
  X,
} from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { sdk } from '@/lib/appwrite/sdk'
import { EXTERNAL_SERVICES_API_ID } from '@/lib/api-explorer/external-services-spec'
import { projectExternalOperationId } from '@/lib/api-explorer/project-external-services'
import { useT } from '@/lib/i18n/translate'
import { functionsQueryOptions } from '@/lib/react-query/hooks/functions'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import {
  ExternalServiceTestPanel,
  parseObject,
} from './ExternalServiceTestPanel'
import type { InputSchema } from './ExternalServiceTestPanel'
import { ExternalServiceTestResult } from './ExternalServiceTestResult'
import type {
  ResultOperation,
  ResultSchema,
  TestResponse,
} from './ExternalServiceTestResult'
import {
  ExternalServiceMetrics,
  failedTestMetrics,
} from './ExternalServiceMetrics'
import type { EndpointMetrics, RunMetrics } from './ExternalServiceMetrics'
import { ExternalServiceVariables } from './ExternalServiceVariables'
import {
  readExternalServiceTest,
  type TestStreamProgress,
} from './external-service-stream'

type Environment = 'test' | 'production'
type ServiceView =
  | 'try'
  | 'performance'
  | 'settings'
  | 'operations'
  | 'variables'
const environments: Environment[] = ['test', 'production']
type ProviderOptions = {
  id?: string
  enabled?: boolean
  priority?: number
  timeoutSeconds?: number
  settings?: object
}
type Profile = {
  providers: string[]
  filter: string
  providerOptions?: Record<string, ProviderOptions>
}
type OperationContract = {
  mode: 'stream' | 'direct'
  readOnly?: boolean
  fallback?: boolean
  requireOfferId?: boolean
}
type DirectTarget = { providerId: string; offerId?: string }
type Configuration = Record<Environment, Profile> & {
  contract?: OperationContract
  inputSchema?: InputSchema | null
  providerSchema: object | null
  resultSchema: ResultSchema
}
export type ExternalServiceEndpoint = {
  id: string
  name: string
  parentId?: string
  configuration: Configuration
}
type Endpoint = ExternalServiceEndpoint

function executionUrl(
  apiBase: string,
  endpoint: Endpoint,
  environment: Environment,
) {
  const parent = endpoint.parentId
    ? '/' + encodeURIComponent(endpoint.parentId) + '/operations'
    : ''
  return (
    apiBase + parent + '/' + encodeURIComponent(endpoint.id) + '/' + environment
  )
}
type FunctionOption = { $id: string; name: string }
type Draft = {
  id: string
  name: string
  profiles: Record<Environment, Profile>
  providerSettings: Record<Environment, Record<string, string>>
  contract?: OperationContract
  inputSchema: string
  providerSchema: string
  resultSchema: string
}

const exampleInputSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    city: { type: 'string' },
    limit: { type: 'integer', minimum: 1, default: 10 },
  },
  required: ['city'],
}

const exampleSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    price: { type: 'number' },
    currency: { type: 'string' },
  },
  required: ['id', 'name', 'price', 'currency'],
}

function makeDraft(endpoint?: Endpoint): Draft {
  const config = endpoint?.configuration
  return {
    id: endpoint?.id ?? '',
    name: endpoint?.name ?? '',
    contract: config?.contract,
    profiles: {
      test: config?.test ?? { providers: [], filter: '' },
      production: config?.production ?? { providers: [], filter: '' },
    },
    providerSettings: Object.fromEntries(
      environments.map((environment) => [
        environment,
        Object.fromEntries(
          Object.entries(config?.[environment].providerOptions ?? {})
            .filter(([, options]) => options.settings !== undefined)
            .map(([id, options]) => [
              id,
              JSON.stringify(options.settings, null, 2),
            ]),
        ),
      ]),
    ) as Draft['providerSettings'],
    inputSchema: config?.inputSchema
      ? JSON.stringify(config.inputSchema, null, 2)
      : '',
    providerSchema: config?.providerSchema
      ? JSON.stringify(config.providerSchema, null, 2)
      : '',
    resultSchema: JSON.stringify(
      config?.resultSchema ?? { type: 'object' },
      null,
      2,
    ),
  }
}

function createEndpointId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 28)
    .replace(/^-+|-+$/g, '')
  return (slug || 'service') + '-' + crypto.randomUUID().slice(0, 7)
}

export function ExternalServices({ projectId }: { projectId: string }) {
  const t = useT()
  const queryClient = useQueryClient()
  const client = sdk.forProject(projectId).project.client
  const apiBase = client.config.endpoint + '/external-services'
  const queryKey = ['project', projectId, 'external-services']
  const [environment, setEnvironment] = useState<Environment>('test')
  const [revision, setRevision] = useState(0)
  const [selection, setSelection] = useState<Endpoint | 'new' | null>(null)
  const [newParent, setNewParent] = useState<Endpoint>()
  const [testProgress, setTestProgress] = useState<TestStreamProgress>()
  const testAbort = useRef<AbortController>(null)
  useEffect(() => () => testAbort.current?.abort(), [projectId])
  const [view, setView] = useState<ServiceView>('try')
  const endpoints = useQuery<{ endpoints: Endpoint[] }>({
    queryKey,
    queryFn: () => client.call('get', new URL(apiBase)),
  })
  const items = endpoints.data?.endpoints ?? []
  const services = items.filter((item) => !item.parentId)
  const active = selection ?? services[0]
  const parent =
    active === 'new'
      ? newParent
      : items.find((item) => item.id === active?.parentId)
  const endpointId = active && active !== 'new' ? active.id : ''
  const metricsKey = [...queryKey, 'metrics', endpointId, environment]
  const metrics = useQuery<EndpointMetrics>({
    queryKey: metricsKey,
    queryFn: () =>
      client.call(
        'get',
        new URL(
          apiBase +
            '/' +
            encodeURIComponent(endpointId) +
            '/metrics/' +
            environment,
        ),
      ),
    enabled: !!endpointId && view === 'performance',
    refetchInterval: 15000,
  })
  const functions = useQuery({
    ...functionsQueryOptions(projectId, 0, 100),
    enabled: !!active,
  })

  function updateList(endpoint?: Endpoint, removedId?: string) {
    queryClient.setQueryData<{ endpoints: Endpoint[] }>(queryKey, (current) => {
      const remaining = (current?.endpoints ?? []).filter(
        (item) => item.id !== (endpoint?.id ?? removedId),
      )
      return { endpoints: endpoint ? [...remaining, endpoint] : remaining }
    })
  }

  const save = useMutation({
    mutationFn: ({
      id,
      name,
      configuration,
      parentId,
      createOnly,
    }: Endpoint & { createOnly: boolean }): Promise<Endpoint> =>
      client.call(
        'put',
        new URL(apiBase + '/' + encodeURIComponent(id)),
        { 'content-type': 'application/json' },
        { name, configuration, parentId, createOnly },
      ),
    onSuccess: (endpoint, { createOnly }) => {
      updateList(endpoint)
      setSelection(endpoint)
      setRevision((current) => current + 1)
      test.reset()
      if (createOnly && endpoint.configuration.test.providers.length > 0) {
        setView('try')
      }
      void queryClient.invalidateQueries({ queryKey })
      toast.success(t('External service endpoint saved'))
    },
  })
  const remove = useMutation({
    mutationFn: (id: string) =>
      client.call('delete', new URL(apiBase + '/' + encodeURIComponent(id))),
    onSuccess: (_, id) => {
      updateList(undefined, id)
      setSelection(parent ?? null)
      setEnvironment('test')
      setView(parent ? 'operations' : 'try')
      setRevision((current) => current + 1)
      test.reset()
      void queryClient.invalidateQueries({ queryKey })
    },
    onError: (error) =>
      toast.error(getErrorMessage(error, t('Could not delete the endpoint.'))),
  })
  const test = useMutation({
    mutationFn: async ({
      endpoint,
      input,
      target,
    }: {
      endpoint: Endpoint
      input: object
      target?: DirectTarget
    }): Promise<TestResponse> => {
      const controller = new AbortController()
      testAbort.current = controller
      const { uri, options } = client.prepareRequest(
        'post',
        new URL(executionUrl(apiBase, endpoint, 'test')),
        { 'content-type': 'application/json' },
        { input, stream: true, ...target },
      )
      try {
        const response = await fetch(uri, {
          ...options,
          signal: controller.signal,
        })
        return await readExternalServiceTest(response, setTestProgress)
      } finally {
        testAbort.current = null
      }
    },
    onSettled: (_, __, { endpoint: { id } }) => {
      void queryClient.invalidateQueries({
        queryKey: [...queryKey, 'metrics', id, 'test'],
      })
    },
  })

  function select(next: Endpoint | 'new', mainService?: Endpoint) {
    if (next !== 'new' && next.id === endpointId) return
    setNewParent(next === 'new' ? mainService : undefined)
    save.reset()
    test.reset()
    setTestProgress(undefined)
    setSelection(next)
    setEnvironment('test')
    setView(next === 'new' ? 'settings' : 'try')
    setRevision((current) => current + 1)
  }

  const busy = save.isPending || remove.isPending || test.isPending

  function endpointButton(endpoint: Endpoint) {
    return (
      <button
        key={endpoint.id}
        type="button"
        className="block w-full rounded-lg px-3 py-2 text-start hover:bg-muted aria-pressed:bg-muted"
        aria-pressed={endpoint.id === endpointId}
        disabled={busy}
        onClick={() => select(endpoint)}
      >
        <span className="block truncate text-sm font-medium">
          {endpoint.name}
        </span>
      </button>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">
            {t('External service providers')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(
              'Set up a service, run a test, and see how each provider performs.',
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link
              to="/projects/$projectId/playground"
              params={{ projectId }}
              search={{
                service: EXTERNAL_SERVICES_API_ID,
                operation:
                  active && active !== 'new'
                    ? projectExternalOperationId(active.id)
                    : 'externalServicesRunService',
              }}
            >
              {t('Playground')}
            </Link>
          </Button>
          <Button
            onClick={() => select('new')}
            disabled={save.isPending || remove.isPending || test.isPending}
          >
            <Plus aria-hidden className="size-4" /> {t('New service')}
          </Button>
        </div>
      </header>

      {endpoints.isError && (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(
            endpoints.error,
            t('Could not load external services.'),
          )}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav
          aria-label={t('External service providers')}
          className="h-fit max-h-56 space-y-1 overflow-y-auto rounded-xl border border-border bg-card p-2 lg:max-h-[70vh]"
        >
          {endpoints.isPending && (
            <p className="p-2 text-sm text-muted-foreground" role="status">
              {t('Loading…')}
            </p>
          )}
          {endpoints.data?.endpoints.length === 0 && (
            <p className="p-2 text-sm text-muted-foreground">
              {t('No external service endpoints yet.')}
            </p>
          )}
          {services.map((service) => (
            <div key={service.id}>
              {endpointButton(service)}
              <div className="ms-3 border-s ps-2">
                {items
                  .filter((item) => item.parentId === service.id)
                  .map(endpointButton)}
              </div>
            </div>
          ))}
        </nav>

        {active && (
          <EndpointEditor
            key={endpointId + ':' + revision}
            view={view}
            onViewChange={setView}
            environment={environment}
            onEnvironmentChange={setEnvironment}
            projectId={projectId}
            apiBase={apiBase}
            endpoint={active === 'new' ? undefined : active}
            parent={parent}
            operations={items.filter((item) => item.parentId === endpointId)}
            onSelect={select}
            onAddOperation={(service) => select('new', service)}
            functions={functions.data?.functions ?? []}
            metrics={metrics.data}
            metricsError={metrics.error}
            metricsLoading={metrics.isLoading}
            metricsRefreshing={metrics.isFetching}
            onRefreshMetrics={() => void metrics.refetch()}
            testRun={test.data?.metrics ?? failedTestMetrics(test.error)}
            busy={busy}
            saving={save.isPending}
            error={save.error}
            result={test.data}
            testError={test.error}
            testProgress={testProgress}
            testing={test.isPending}
            onSave={(value) =>
              save.mutate({
                ...value,
                parentId: parent?.id,
                createOnly: active === 'new',
              })
            }
            onDelete={(id) => remove.mutate(id)}
            onTest={(endpoint, input, target) => {
              setTestProgress(undefined)
              test.mutate({ endpoint, input, target })
            }}
          />
        )}
      </div>
    </div>
  )
}

function EndpointEditor({
  projectId,
  endpoint,
  parent,
  operations,
  onSelect,
  onAddOperation,
  view,
  onViewChange,
  apiBase,
  functions,
  metrics,
  metricsError,
  metricsLoading,
  metricsRefreshing,
  onRefreshMetrics,
  testRun,
  busy,
  saving,
  error,
  result,
  testError,
  testProgress,
  environment,
  onEnvironmentChange,
  testing,
  onSave,
  onDelete,
  onTest,
}: {
  projectId: string
  endpoint?: Endpoint
  parent?: Endpoint
  operations: Endpoint[]
  onSelect: (endpoint: Endpoint) => void
  onAddOperation: (service: Endpoint) => void
  view: ServiceView
  onViewChange: (view: ServiceView) => void
  apiBase: string
  functions: FunctionOption[]
  metrics?: EndpointMetrics
  metricsError: Error | null
  metricsLoading: boolean
  metricsRefreshing: boolean
  onRefreshMetrics: () => void
  testRun?: RunMetrics
  environment: Environment
  onEnvironmentChange: (environment: Environment) => void
  busy: boolean
  saving: boolean
  error: Error | null
  result?: TestResponse
  testError: Error | null
  testProgress?: TestStreamProgress
  testing: boolean
  onSave: (endpoint: Endpoint) => void
  onDelete: (id: string) => void
  onTest: (endpoint: Endpoint, input: object, target?: DirectTarget) => void
}) {
  const t = useT()
  const [draft, setDraft] = useState(() => makeDraft(endpoint))
  const [localError, setLocalError] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [testProvider, setTestProvider] = useState('')
  const [testOfferId, setTestOfferId] = useState('')
  const testContract = endpoint?.configuration.contract
  const testProfile = endpoint?.configuration.test
  const testProviders =
    testProfile?.providers.filter(
      (id) => testProfile.providerOptions?.[id]?.enabled !== false,
    ) ?? []
  const selectedProvider = testProvider || testProviders[0] || ''
  const directTarget =
    testContract?.mode === 'direct'
      ? {
          providerId:
            testProfile?.providerOptions?.[selectedProvider]?.id ||
            selectedProvider,
          ...(testOfferId.trim() && { offerId: testOfferId.trim() }),
        }
      : undefined
  const [openedOperation, setOpenedOperation] = useState<{
    endpoint: Endpoint
    label: string
  }>()
  const operationResult = useMutation({
    mutationFn: async ({
      operation,
      field,
      value,
      target,
    }: {
      operation: Endpoint
      field: string
      value: string
      target?: DirectTarget
    }): Promise<TestResponse> => {
      const { uri, options } = sdk
        .forProject(projectId)
        .project.client.prepareRequest(
          'post',
          new URL(executionUrl(apiBase, operation, 'test')),
          { 'content-type': 'application/json' },
          { input: { [field]: value }, stream: true, ...target },
        )
      const result = await readExternalServiceTest(await fetch(uri, options))
      if (result.status === 'failed') throw new Error('The provider failed.')
      return result
    },
  })
  const resultOperations = (
    endpoint?.configuration.resultSchema['x-operations'] ?? []
  ).flatMap((action) => {
    const operation = operations.find((entry) => entry.id === action.endpointId)
    const test = operation?.configuration.test
    if (
      !test?.providers.length ||
      operation?.configuration.inputSchema?.properties?.[action.field]?.type !==
        'string'
    ) {
      return []
    }
    if (operation.configuration.contract?.mode !== 'direct') return [action]
    if (!endpoint?.configuration.resultSchema.properties?.providerId) return []
    const providerIds = test.providers
      .filter((id) => test.providerOptions?.[id]?.enabled !== false)
      .map((id) => test.providerOptions?.[id]?.id || id)
    return providerIds.length ? [{ ...action, providerIds }] : []
  })

  function openOperation(
    action: ResultOperation,
    value: string,
    providerId?: string,
  ) {
    const operation = operations.find((entry) => entry.id === action.endpointId)
    if (!operation) return
    const contract = operation.configuration.contract
    const target =
      contract?.mode === 'direct' && providerId
        ? { providerId, ...(contract.requireOfferId && { offerId: value }) }
        : undefined
    operationResult.reset()
    setOpenedOperation({ endpoint: operation, label: action.label })
    operationResult.mutate({ operation, field: action.field, value, target })
  }

  const profile = draft.profiles[environment]
  const endpointUrl = endpoint
    ? executionUrl(apiBase, endpoint, environment)
    : ''
  const unsaved = JSON.stringify(draft) !== JSON.stringify(makeDraft(endpoint))
  function changeProfile(profile: Profile) {
    setDraft((prev) => ({
      ...prev,
      profiles: { ...prev.profiles, [environment]: profile },
    }))
  }

  function submit() {
    setLocalError('')
    const invalidEnvironment = environments.find((item) =>
      draft.profiles[item].providers.some((provider) => !provider.trim()),
    )
    if (invalidEnvironment) {
      onEnvironmentChange(invalidEnvironment)
      setLocalError(
        t('Choose a function for each provider or remove the empty row.'),
      )
      return
    }
    const savedOptions: Partial<
      Record<Environment, Record<string, ProviderOptions>>
    > = {}
    if (draft.contract) {
      for (const item of environments) {
        const profile = draft.profiles[item]
        try {
          savedOptions[item] = Object.fromEntries(
            profile.providers.flatMap((id) => {
              const { settings: _oldSettings, ...options } =
                profile.providerOptions?.[id] ?? {}
              const settings = draft.providerSettings[item]
              const raw = Object.hasOwn(settings, id) ? settings[id].trim() : ''
              if (!raw && !Object.keys(options).length) return []
              return [
                [
                  id,
                  {
                    ...options,
                    ...(raw ? { settings: parseObject(raw) } : {}),
                  },
                ],
              ]
            }),
          )
        } catch {
          onEnvironmentChange(item)
          setLocalError(t('Provider settings must be a valid JSON object.'))
          return
        }
      }
    }
    try {
      const resultSchema = parseObject(draft.resultSchema) as ResultSchema
      const inputSchema = draft.inputSchema.trim()
        ? (parseObject(draft.inputSchema) as InputSchema)
        : null
      const providerSchema = draft.providerSchema.trim()
        ? parseObject(draft.providerSchema)
        : null
      onSave({
        id: draft.id.trim() || createEndpointId(draft.name),
        name: draft.name.trim(),
        configuration: {
          ...(Object.fromEntries(
            environments.map((item) => {
              const profile = draft.profiles[item]
              return [
                item,
                {
                  providers: profile.providers,
                  filter: profile.filter,
                  ...(draft.contract && {
                    providerOptions: savedOptions[item],
                  }),
                },
              ]
            }),
          ) as Record<Environment, Profile>),
          ...(draft.contract && { contract: draft.contract }),
          inputSchema,
          resultSchema,
          providerSchema,
        },
      })
    } catch {
      setLocalError(t('Enter valid JSON objects for the endpoint schemas.'))
    }
  }

  const readyToTest = testProviders.length > 0
  const environmentTabs = (
    <div
      role="group"
      aria-label={t('Service environment')}
      className="inline-flex w-fit gap-1 rounded-lg border border-border p-1"
    >
      {environments.map((item) => (
        <Button
          key={item}
          type="button"
          variant={environment === item ? 'secondary' : 'ghost'}
          size="sm"
          aria-pressed={environment === item}
          onClick={() => onEnvironmentChange(item)}
        >
          {item === 'test' ? t('Test') : t('Production')}
        </Button>
      ))}
    </div>
  )

  return (
    <section className="min-w-0 rounded-xl border border-border bg-card">
      <header className="flex flex-wrap items-center gap-3 px-4 pt-5 sm:px-6">
        <div className="rounded-lg bg-muted p-2 text-muted-foreground">
          <Network aria-hidden className="size-5" />
        </div>
        <h2 className="min-w-0 break-words text-lg font-semibold">
          {endpoint?.name ?? (parent ? t('New operation') : t('New service'))}
        </h2>
        {parent && (
          <Button
            type="button"
            variant="link"
            disabled={busy}
            onClick={() => onSelect(parent)}
          >
            {t('Main service')} <bdi>{parent.name}</bdi>
          </Button>
        )}
        {unsaved && (
          <Button
            type="button"
            size="sm"
            variant="link"
            onClick={() => onViewChange('settings')}
          >
            {t('Unsaved changes')}
          </Button>
        )}
      </header>
      <Tabs
        value={view}
        onValueChange={(next) => {
          if (
            next === 'try' ||
            next === 'performance' ||
            next === 'settings' ||
            next === 'operations' ||
            next === 'variables'
          )
            onViewChange(next)
        }}
      >
        <div className="mt-4 overflow-x-auto border-b border-border px-2 sm:px-5">
          <TabsList aria-label={t('External service details')}>
            {endpoint && (
              <>
                <TabsTrigger value="try">
                  <FlaskConical aria-hidden className="size-4" />{' '}
                  {t('Try service')}
                </TabsTrigger>
                <TabsTrigger value="performance">
                  <ChartColumn aria-hidden className="size-4" />{' '}
                  {t('Performance')}
                </TabsTrigger>
              </>
            )}
            {endpoint && !parent && (
              <>
                <TabsTrigger value="operations">
                  {t('Service operations')}
                </TabsTrigger>
                <TabsTrigger value="variables">
                  {t('Service variables')}
                </TabsTrigger>
              </>
            )}
            <TabsTrigger value="settings">
              <Settings2 aria-hidden className="size-4" /> {t('Setup')}
            </TabsTrigger>
          </TabsList>
        </div>
        {endpoint && (
          <>
            <TabsContent
              value="try"
              forceMount
              className="space-y-4 p-4 data-[state=inactive]:hidden sm:p-6"
            >
              {readyToTest && directTarget && testContract && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="external-test-provider">
                      {t('Target provider')}
                    </Label>
                    <Select
                      value={selectedProvider}
                      onValueChange={setTestProvider}
                      disabled={testing}
                    >
                      <SelectTrigger id="external-test-provider">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {testProviders.map((id) => (
                          <SelectItem key={id} value={id}>
                            {testProfile?.providerOptions?.[id]?.id || id}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="external-test-offer">{t('Offer ID')}</Label>
                    <Input
                      id="external-test-offer"
                      value={testOfferId}
                      disabled={testing}
                      required={testContract.requireOfferId}
                      onChange={(event) => setTestOfferId(event.target.value)}
                    />
                  </div>
                </div>
              )}
              {readyToTest ? (
                <ExternalServiceTestPanel
                  schema={endpoint.configuration.inputSchema}
                  resultSchema={endpoint.configuration.resultSchema}
                  disabled={
                    busy ||
                    unsaved ||
                    (!!testContract?.requireOfferId && !testOfferId.trim())
                  }
                  testing={testing}
                  result={result}
                  error={testError}
                  progress={testProgress}
                  operations={resultOperations}
                  onOpen={openOperation}
                  onTest={(input) => onTest(endpoint, input, directTarget)}
                />
              ) : (
                <div className="space-y-3 rounded-lg border border-border p-4">
                  <p className="text-sm">
                    {t('Choose a test provider to run your first request.')}
                  </p>
                  <Button
                    type="button"
                    onClick={() => {
                      onEnvironmentChange('test')
                      onViewChange('settings')
                    }}
                  >
                    {t('Set up a test provider')}
                  </Button>
                </div>
              )}
              {readyToTest && unsaved && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onViewChange('settings')}
                >
                  {t('Return to setup to save changes')}
                </Button>
              )}
              {testRun && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    onEnvironmentChange('test')
                    onViewChange('performance')
                  }}
                >
                  {t('View test timing')}
                </Button>
              )}
            </TabsContent>
            <TabsContent value="performance" className="space-y-4 p-4 sm:p-6">
              {environmentTabs}
              <ExternalServiceMetrics
                statistics={metrics}
                testRun={environment === 'test' ? testRun : undefined}
                functions={functions}
                loading={metricsLoading}
                refreshing={metricsRefreshing}
                error={metricsError}
                onRefresh={onRefreshMetrics}
              />
            </TabsContent>
          </>
        )}
        {endpoint && !parent && (
          <>
            <TabsContent value="operations" className="space-y-4 p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  {t(
                    'Add related operations such as hotel details or booking.',
                  )}
                </p>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => onAddOperation(endpoint)}
                >
                  <Plus aria-hidden className="size-4" />
                  {t('New operation')}
                </Button>
              </div>
              {operations.length === 0 ? (
                <p className="rounded-lg border p-4 text-sm text-muted-foreground">
                  {t('No service operations yet.')}
                </p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {operations.map((operation) => (
                    <li
                      key={operation.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3"
                    >
                      <div className="min-w-0">
                        <p className="break-words font-medium">
                          {operation.name}
                        </p>
                        <code
                          dir="ltr"
                          className="break-all text-xs text-muted-foreground"
                        >
                          {operation.id}
                        </code>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={busy}
                        onClick={() => onSelect(operation)}
                      >
                        {t('Open operation')}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>
            <TabsContent value="variables" className="p-4 sm:p-6">
              <ExternalServiceVariables
                projectId={projectId}
                apiBase={apiBase}
                service={endpoint}
                operations={operations}
                functions={functions}
              />
            </TabsContent>
          </>
        )}
        <TabsContent value="settings" className="p-4 sm:p-6">
          <form
            id="external-endpoint-editor"
            onSubmit={(event) => {
              event.preventDefault()
              if (!busy) submit()
            }}
            className="space-y-6"
          >
            <div className="space-y-2">
              <Label htmlFor="external-endpoint-name">
                {parent ? t('Operation name') : t('Service name')}
              </Label>
              <Input
                id="external-endpoint-name"
                value={draft.name}
                required
                maxLength={128}
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
              />
            </div>

            <div className="space-y-4 rounded-lg border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{t('Providers')}</h3>
                {environmentTabs}
              </div>
              <p className="text-sm text-muted-foreground">
                {environment === 'test'
                  ? t(
                      'These functions run when you try the service from the Console.',
                    )
                  : t(
                      'These functions run when your app calls the production URL.',
                    )}
              </p>
              <div className="space-y-2">
                <Label htmlFor="external-contract-mode">
                  {t('Operation mode')}
                </Label>
                <Select
                  value={draft.contract?.mode ?? 'legacy'}
                  onValueChange={(mode) =>
                    setDraft({
                      ...draft,
                      contract:
                        mode === 'legacy'
                          ? undefined
                          : { mode: mode === 'direct' ? 'direct' : 'stream' },
                    })
                  }
                >
                  <SelectTrigger id="external-contract-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="legacy">
                      {t('Existing endpoint')}
                    </SelectItem>
                    <SelectItem value="stream">
                      {t('Stream provider results')}
                    </SelectItem>
                    <SelectItem value="direct">
                      {t('Target one provider')}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {draft.contract?.mode === 'direct' && (
                <fieldset className="flex flex-wrap gap-4 text-sm">
                  <Label>
                    <input
                      type="checkbox"
                      checked={draft.contract.requireOfferId ?? false}
                      onChange={(event) => {
                        const requireOfferId = event.target.checked
                        setDraft({
                          ...draft,
                          contract: {
                            mode: 'direct',
                            ...draft.contract,
                            requireOfferId,
                            ...(requireOfferId && {
                              fallback: false,
                              readOnly: false,
                            }),
                          },
                        })
                      }}
                    />
                    {t('Require an offer ID')}
                  </Label>
                  <Label>
                    <input
                      type="checkbox"
                      disabled={draft.contract.requireOfferId}
                      checked={draft.contract.fallback ?? false}
                      onChange={(event) => {
                        const fallback = event.target.checked
                        setDraft({
                          ...draft,
                          contract: {
                            mode: 'direct',
                            ...draft.contract,
                            readOnly: fallback,
                            fallback,
                          },
                        })
                      }}
                    />
                    {t('Allow fallback for read-only requests')}
                  </Label>
                </fieldset>
              )}
              {profile.providers.map((provider, index) => (
                <div className="space-y-3" key={environment + ':' + index}>
                  <div className="flex items-start gap-2">
                    <FunctionPicker
                      label={t('Provider function')}
                      value={provider}
                      functions={functions}
                      unavailable={profile.providers
                        .filter((_, item) => item !== index)
                        .concat(profile.filter)}
                      onChange={(id) =>
                        changeProfile({
                          ...profile,
                          providers: profile.providers.map((current, item) =>
                            item === index ? id : current,
                          ),
                        })
                      }
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={t('Remove provider function')}
                      className="mt-6"
                      onClick={() =>
                        changeProfile({
                          ...profile,
                          providers: profile.providers.filter(
                            (_, item) => item !== index,
                          ),
                        })
                      }
                    >
                      <X className="size-4" aria-hidden />
                    </Button>
                  </div>
                  {draft.contract && provider && (
                    <ProviderBinding
                      value={profile.providerOptions?.[provider] ?? {}}
                      settings={
                        Object.hasOwn(
                          draft.providerSettings[environment],
                          provider,
                        )
                          ? draft.providerSettings[environment][provider]
                          : ''
                      }
                      onSettingsChange={(settings) =>
                        setDraft((previous) => ({
                          ...previous,
                          providerSettings: {
                            ...previous.providerSettings,
                            [environment]: {
                              ...previous.providerSettings[environment],
                              [provider]: settings,
                            },
                          },
                        }))
                      }
                      onChange={(options) =>
                        changeProfile({
                          ...profile,
                          providerOptions: {
                            ...profile.providerOptions,
                            [provider]: options,
                          },
                        })
                      }
                    />
                  )}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    changeProfile({
                      ...profile,
                      providers: [...profile.providers, ''],
                    })
                  }
                >
                  <Plus aria-hidden className="size-4" /> {t('Add provider')}
                </Button>
                <Button type="button" size="sm" variant="link" asChild>
                  <Link
                    to="/projects/$projectId/functions"
                    params={{ projectId }}
                  >
                    {t('Open Functions')}{' '}
                    <ArrowUpRight className="size-4" aria-hidden />
                  </Link>
                </Button>
              </div>
              <details
                open={profile.filter ? true : undefined}
                className="group border-t border-border pt-3"
              >
                <summary className="cursor-pointer text-sm font-medium">
                  {t('Result filter function')}
                </summary>
                <div className="mt-3">
                  <FunctionPicker
                    key={environment}
                    label={t('Result filter function')}
                    value={profile.filter}
                    functions={functions}
                    unavailable={profile.providers}
                    optional
                    onChange={(filter) => changeProfile({ ...profile, filter })}
                  />
                </div>
              </details>
            </div>

            <details className="space-y-4 rounded-lg border border-border p-4">
              <summary className="cursor-pointer text-sm font-medium">
                {t('Advanced settings')}
              </summary>
              <div className="space-y-2">
                <Label htmlFor="external-endpoint-id">{t('Endpoint ID')}</Label>
                <Input
                  id="external-endpoint-id"
                  dir="ltr"
                  placeholder={t('Generated automatically')}
                  value={draft.id}
                  readOnly={Boolean(endpoint)}
                  maxLength={36}
                  onChange={(event) =>
                    setDraft({ ...draft, id: event.target.value })
                  }
                />
              </div>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="external-input-schema">
                    {t('Request input schema')}
                  </Label>
                  <Textarea
                    id="external-input-schema"
                    dir="ltr"
                    rows={6}
                    spellCheck={false}
                    aria-describedby="external-input-schema-help"
                    className="font-mono text-xs"
                    value={draft.inputSchema}
                    onChange={(event) =>
                      setDraft({ ...draft, inputSchema: event.target.value })
                    }
                  />
                  <p
                    id="external-input-schema-help"
                    className="text-xs text-muted-foreground"
                  >
                    {t(
                      'Define the input fields as a JSON schema. Leave blank to test with raw JSON.',
                    )}
                  </p>
                  {!draft.inputSchema.trim() && (
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto px-0"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          inputSchema: JSON.stringify(
                            exampleInputSchema,
                            null,
                            2,
                          ),
                        })
                      }
                    >
                      {t('Use example schema')}
                    </Button>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="external-result-schema">
                    {t('Result item schema')}
                  </Label>
                  <Textarea
                    id="external-result-schema"
                    dir="ltr"
                    rows={9}
                    spellCheck={false}
                    className="font-mono text-xs"
                    value={draft.resultSchema}
                    onChange={(event) =>
                      setDraft({ ...draft, resultSchema: event.target.value })
                    }
                    aria-describedby="external-result-schema-help"
                  />
                  <p
                    id="external-result-schema-help"
                    className="text-xs text-muted-foreground"
                  >
                    {t(
                      'The test table follows these properties. Use title to label a column and x-hidden to hide it.',
                    )}
                  </p>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto px-0"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        resultSchema: JSON.stringify(exampleSchema, null, 2),
                      })
                    }
                  >
                    {t('Use example result schema')}
                  </Button>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="external-provider-schema">
                    {t('Provider item schema')}
                  </Label>
                  <Textarea
                    id="external-provider-schema"
                    dir="ltr"
                    rows={4}
                    spellCheck={false}
                    className="font-mono text-xs"
                    value={draft.providerSchema}
                    onChange={(event) =>
                      setDraft({ ...draft, providerSchema: event.target.value })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    {t(
                      'Leave blank to use the result schema for provider items.',
                    )}
                  </p>
                </div>
              </div>

              <details className="rounded-lg border border-border p-3 text-sm">
                <summary className="cursor-pointer font-medium">
                  {t('Function payload and response')}
                </summary>
                <p className="mt-3 text-muted-foreground">
                  {t(
                    draft.contract
                      ? 'Contract adapters receive the provider ID and correlation ID. The filter runs separately for each provider batch.'
                      : 'Providers receive input, environment and endpointId. The filter also receives the combined data array.',
                  )}
                </p>
                <p className="mt-2 text-muted-foreground">
                  {t(
                    'Each function returns a JSON object with a data array. The endpoint validates every item against its schema.',
                  )}
                </p>
                <pre
                  dir="ltr"
                  className="mt-3 overflow-x-auto rounded-md bg-muted p-3 text-xs"
                >
                  {JSON.stringify(
                    {
                      data: [
                        {
                          id: 'hotel-1',
                          name: 'Hotel',
                          price: 120,
                          currency: 'USD',
                        },
                      ],
                    },
                    null,
                    2,
                  )}
                </pre>
              </details>

              {endpoint && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="external-endpoint-url">
                      {t('API URL')} · POST
                    </Label>
                    <div className="flex gap-2">
                      <Input
                        id="external-endpoint-url"
                        dir="ltr"
                        value={endpointUrl}
                        readOnly
                      />
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label={t('Copy API URL')}
                        onClick={() => {
                          void navigator.clipboard
                            .writeText(endpointUrl)
                            .then(() => toast.success(t('Copied')))
                            .catch(() =>
                              toast.error(t('Could not copy the URL.')),
                            )
                        }}
                      >
                        <Copy className="size-4" aria-hidden />
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </details>

            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                disabled={busy || !draft.name.trim() || !unsaved}
              >
                {saving
                  ? t('Saving…')
                  : endpoint
                    ? t('Save changes')
                    : parent
                      ? t('Create operation')
                      : t('Create service')}
              </Button>
              {endpoint && (
                <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
                  <AlertDialogTrigger asChild>
                    <Button type="button" variant="outline" disabled={busy}>
                      <Trash2 className="size-4" aria-hidden />{' '}
                      {t('Delete endpoint')}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        {t('Delete this endpoint?')}
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        {t('Deleting this endpoint disables its API URL.')}
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
                      <Button
                        variant="destructive"
                        onClick={() => {
                          setDeleteOpen(false)
                          onDelete(endpoint.id)
                        }}
                      >
                        {t('Delete endpoint')}
                      </Button>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          </form>

          {(localError || error) && (
            <p role="alert" className="text-sm text-destructive">
              {localError ||
                getErrorMessage(error, t('Could not save the endpoint.'))}
            </p>
          )}
        </TabsContent>
      </Tabs>
      <Dialog
        open={!!openedOperation}
        onOpenChange={(open) => {
          if (!open) {
            setOpenedOperation(undefined)
            operationResult.reset()
          }
        }}
      >
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              {openedOperation && t(openedOperation.label)}
            </DialogTitle>
            <DialogDescription>
              {t('Results for the selected item')}
            </DialogDescription>
          </DialogHeader>
          {operationResult.isPending && <p role="status">{t('Loading…')}</p>}
          {operationResult.isError && (
            <p role="alert" className="text-sm text-destructive">
              {t('Could not load the selected item. Try a new search.')}
            </p>
          )}
          {openedOperation && operationResult.data && (
            <ExternalServiceTestResult
              result={operationResult.data}
              schema={openedOperation.endpoint.configuration.resultSchema}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}

function FunctionPicker({
  label,
  value,
  functions,
  unavailable,
  optional,
  onChange,
}: {
  label: string
  value: string
  functions: FunctionOption[]
  unavailable: string[]
  optional?: boolean
  onChange: (value: string) => void
}) {
  const t = useT()
  const id = useId()
  const [manual, setManual] = useState(false)
  const unknown = !!value && !functions.some((fn) => fn.$id === value)
  const useManual = manual || unknown

  return (
    <div className="min-w-0 flex-1 space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={useManual ? ':manual' : value || (optional ? ':none' : '')}
        onValueChange={(next) => {
          setManual(next === ':manual')
          if (next !== ':manual') onChange(next === ':none' ? '' : next)
        }}
      >
        <SelectTrigger id={id} aria-label={label} className="w-full">
          <SelectValue placeholder={t('Choose a function')} />
        </SelectTrigger>
        <SelectContent>
          {optional && <SelectItem value=":none">{t('No filter')}</SelectItem>}
          {functions.map((fn) => (
            <SelectItem
              key={fn.$id}
              value={fn.$id}
              disabled={unavailable.includes(fn.$id) && fn.$id !== value}
            >
              {fn.name}
            </SelectItem>
          ))}
          <SelectItem value=":manual">{t('Enter function ID')}</SelectItem>
        </SelectContent>
      </Select>
      {useManual && (
        <Input
          aria-label={t('Function ID')}
          dir="ltr"
          value={value}
          placeholder={t('Function ID')}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  )
}

function ProviderBinding({
  value,
  settings,
  onSettingsChange,
  onChange,
}: {
  value: ProviderOptions
  settings: string
  onSettingsChange: (settings: string) => void
  onChange: (value: ProviderOptions) => void
}) {
  const t = useT()
  const id = useId()
  return (
    <div className="grid items-end gap-2 rounded-md border border-border p-3 sm:grid-cols-3">
      <div className="space-y-1">
        <Label htmlFor={id + '-name'}>{t('Provider ID')}</Label>
        <Input
          id={id + '-name'}
          placeholder={t('Function ID by default')}
          value={value.id ?? ''}
          onChange={(event) =>
            onChange({ ...value, id: event.target.value.trim() || undefined })
          }
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={id + '-priority'}>{t('Priority')}</Label>
        <Input
          id={id + '-priority'}
          type="number"
          min={0}
          max={10000}
          value={value.priority ?? ''}
          placeholder="0"
          onChange={(event) =>
            onChange({
              ...value,
              priority:
                event.target.value === ''
                  ? undefined
                  : Number(event.target.value),
            })
          }
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={id + '-timeout'}>{t('Timeout (seconds)')}</Label>
        <Input
          id={id + '-timeout'}
          type="number"
          min={1}
          max={24}
          value={value.timeoutSeconds ?? ''}
          placeholder="24"
          onChange={(event) =>
            onChange({
              ...value,
              timeoutSeconds:
                event.target.value === ''
                  ? undefined
                  : Number(event.target.value),
            })
          }
        />
      </div>
      <Label>
        <input
          type="checkbox"
          checked={value.enabled ?? true}
          onChange={(event) =>
            onChange({ ...value, enabled: event.target.checked })
          }
        />
        {t('Enabled')}
      </Label>
      <details className="space-y-2 sm:col-span-3">
        <summary className="cursor-pointer text-sm font-medium">
          {t('Provider settings')}
        </summary>
        <Label htmlFor={id + '-settings'} className="sr-only">
          {t('Provider settings')}
        </Label>
        <Textarea
          id={id + '-settings'}
          dir="ltr"
          rows={4}
          spellCheck={false}
          placeholder="{}"
          value={settings}
          onChange={(event) => onSettingsChange(event.target.value)}
          aria-describedby={id + '-settings-help'}
          className="font-mono text-xs"
        />
        <p id={id + '-settings-help'} className="text-xs text-muted-foreground">
          {t(
            'Enter the settings your provider Function accepts. Store credentials in Service variables.',
          )}
        </p>
      </details>
    </div>
  )
}
