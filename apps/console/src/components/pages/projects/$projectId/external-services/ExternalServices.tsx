import { useId, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, Copy, FlaskConical, Plus, Trash2, X } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
import { sdk } from '@/lib/appwrite/sdk'
import { useT } from '@/lib/i18n/translate'
import { functionsQueryOptions } from '@/lib/react-query/hooks/functions'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import { Fly4allTestPanel } from './Fly4allTestPanel'

type Environment = 'test' | 'production'
type Profile = { providers: string[]; filter: string }
type Configuration = Record<Environment, Profile> & {
  providerSchema: object | null
  resultSchema: object
}
type Endpoint = { id: string; name: string; configuration: Configuration }
type FunctionOption = { $id: string; name: string }
type Draft = {
  id: string
  name: string
  profiles: Record<Environment, Profile>
  providerSchema: string
  resultSchema: string
}

const exampleSchema = {
  type: 'object',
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
    profiles: {
      test: config?.test ?? { providers: [], filter: '' },
      production: config?.production ?? { providers: [], filter: '' },
    },
    providerSchema: config?.providerSchema
      ? JSON.stringify(config.providerSchema, null, 2)
      : '',
    resultSchema: JSON.stringify(
      config?.resultSchema ?? exampleSchema,
      null,
      2,
    ),
  }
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
  const endpoints = useQuery<{ endpoints: Endpoint[] }>({
    queryKey,
    queryFn: () => client.call('get', new URL(apiBase)),
  })
  const functions = useQuery({
    ...functionsQueryOptions(projectId, 0, 100),
    enabled: selection !== null,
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
      createOnly,
    }: Endpoint & { createOnly: boolean }): Promise<Endpoint> =>
      client.call(
        'put',
        new URL(apiBase + '/' + encodeURIComponent(id)),
        { 'content-type': 'application/json' },
        { name, configuration, createOnly },
      ),
    onSuccess: (endpoint) => {
      updateList(endpoint)
      setSelection(endpoint)
      setRevision((current) => current + 1)
      test.reset()
      void queryClient.invalidateQueries({ queryKey })
      toast.success(t('External service endpoint saved'))
    },
  })
  const remove = useMutation({
    mutationFn: (id: string) =>
      client.call('delete', new URL(apiBase + '/' + encodeURIComponent(id))),
    onSuccess: (_, id) => {
      updateList(undefined, id)
      setSelection(null)
      void queryClient.invalidateQueries({ queryKey })
    },
    onError: (error) =>
      toast.error(getErrorMessage(error, t('Could not delete the endpoint.'))),
  })
  const test = useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string
      input: object
    }): Promise<{ data: object[] }> =>
      client.call(
        'post',
        new URL(apiBase + '/' + encodeURIComponent(id) + '/test'),
        { 'content-type': 'application/json' },
        { input },
      ),
  })

  function select(next: Endpoint | 'new') {
    save.reset()
    test.reset()
    setSelection(next)
    setEnvironment('test')
    setRevision((current) => current + 1)
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">
            {t('External service providers')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('Combine several functions behind one API endpoint.')}
          </p>
        </div>
        <Button
          onClick={() => select('new')}
          disabled={save.isPending || remove.isPending || test.isPending}
        >
          <Plus aria-hidden className="size-4" /> {t('New endpoint')}
        </Button>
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
          className="h-fit space-y-1 rounded-xl border border-border bg-card p-2"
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
          {endpoints.data?.endpoints.map((endpoint) => (
            <button
              key={endpoint.id}
              type="button"
              className="block w-full rounded-lg px-3 py-2 text-start hover:bg-muted aria-pressed:bg-muted"
              aria-pressed={
                typeof selection === 'object' && selection?.id === endpoint.id
              }
              disabled={save.isPending || remove.isPending || test.isPending}
              onClick={() => select(endpoint)}
            >
              <span className="block truncate text-sm font-medium">
                {endpoint.name}
              </span>
              <span
                className="block truncate text-xs text-muted-foreground"
                dir="ltr"
              >
                {endpoint.id}
              </span>
            </button>
          ))}
        </nav>

        {selection && (
          <EndpointEditor
            key={revision}
            environment={environment}
            onEnvironmentChange={setEnvironment}
            projectId={projectId}
            apiBase={apiBase}
            endpoint={selection === 'new' ? undefined : selection}
            functions={functions.data?.functions ?? []}
            busy={save.isPending || remove.isPending || test.isPending}
            saving={save.isPending}
            error={save.error}
            result={test.data}
            testError={test.error}
            testing={test.isPending}
            onSave={(value) =>
              save.mutate({ ...value, createOnly: selection === 'new' })
            }
            onDelete={(id) => remove.mutate(id)}
            onTest={(id, input) => test.mutate({ id, input })}
          />
        )}
      </div>
    </div>
  )
}

function EndpointEditor({
  projectId,
  endpoint,
  apiBase,
  functions,
  busy,
  saving,
  error,
  result,
  testError,
  environment,
  onEnvironmentChange,
  testing,
  onSave,
  onDelete,
  onTest,
}: {
  projectId: string
  endpoint?: Endpoint
  apiBase: string
  functions: FunctionOption[]
  environment: Environment
  onEnvironmentChange: (environment: Environment) => void
  busy: boolean
  saving: boolean
  error: Error | null
  result?: { data: object[] }
  testError: Error | null
  testing: boolean
  onSave: (endpoint: Endpoint) => void
  onDelete: (id: string) => void
  onTest: (id: string, input: object) => void
}) {
  const t = useT()
  const [draft, setDraft] = useState(() => makeDraft(endpoint))
  const [testInput, setTestInput] = useState('{}')
  const [localError, setLocalError] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const listId = useId()
  const profile = draft.profiles[environment]
  const endpointUrl = endpoint
    ? apiBase + '/' + encodeURIComponent(endpoint.id) + '/' + environment
    : ''
  const unsaved = JSON.stringify(draft) !== JSON.stringify(makeDraft(endpoint))
  const hasHotelTest =
    endpoint?.configuration.test.providers.includes('fly4all-guest-hotels') ===
    true

  function changeProfile(profile: Profile) {
    setDraft((prev) => ({
      ...prev,
      profiles: { ...prev.profiles, [environment]: profile },
    }))
  }

  function parseObject(text: string): object {
    const object: unknown = JSON.parse(text)
    if (object === null || typeof object !== 'object' || Array.isArray(object))
      throw new Error()
    return object
  }

  function submit() {
    setLocalError('')
    try {
      const resultSchema = parseObject(draft.resultSchema)
      const providerSchema = draft.providerSchema.trim()
        ? parseObject(draft.providerSchema)
        : null
      onSave({
        id: draft.id.trim(),
        name: draft.name.trim(),
        configuration: { ...draft.profiles, resultSchema, providerSchema },
      })
    } catch {
      setLocalError(t('Enter valid JSON objects for the item schemas.'))
    }
  }

  function runTest() {
    if (!endpoint) return
    setLocalError('')
    try {
      onTest(endpoint.id, parseObject(testInput))
    } catch {
      setLocalError(t('Enter a valid JSON object for the test input.'))
    }
  }

  return (
    <section className="min-w-0 space-y-6 rounded-xl border border-border bg-card p-4 sm:p-6">
      {endpoint && environment === 'test' && hasHotelTest && (
        <Fly4allTestPanel
          disabled={busy || unsaved}
          testing={testing}
          result={result}
          error={testError}
          onSearch={(input) => onTest(endpoint.id, input)}
        />
      )}
      <form
        id="external-endpoint-editor"
        onSubmit={(event) => {
          event.preventDefault()
          if (!busy) submit()
        }}
        className="space-y-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="external-endpoint-name">{t('Endpoint name')}</Label>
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
          <div className="space-y-2">
            <Label htmlFor="external-endpoint-id">{t('Endpoint ID')}</Label>
            <Input
              id="external-endpoint-id"
              dir="ltr"
              placeholder="hotel-search"
              value={draft.id}
              readOnly={Boolean(endpoint)}
              required
              maxLength={36}
              onChange={(event) =>
                setDraft({ ...draft, id: event.target.value })
              }
            />
          </div>
        </div>

        <Tabs
          value={environment}
          onValueChange={(next) => {
            if (next === 'test' || next === 'production')
              onEnvironmentChange(next)
          }}
        >
          <TabsList>
            <TabsTrigger value="test">{t('Test')}</TabsTrigger>
            <TabsTrigger value="production">{t('Production')}</TabsTrigger>
          </TabsList>
          <TabsContent
            value={environment}
            className="space-y-4 rounded-lg border border-border p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                {t('Provider functions')}
              </h2>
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
                <Plus className="size-4" aria-hidden />{' '}
                {t('Add provider function')}
              </Button>
            </div>
            {profile.providers.map((provider, index) => (
              <div className="flex items-center gap-2" key={index}>
                <Input
                  aria-label={t('Provider function ID')}
                  dir="ltr"
                  list={listId}
                  value={provider}
                  required
                  onChange={(event) =>
                    changeProfile({
                      ...profile,
                      providers: profile.providers.map((id, i) =>
                        i === index ? event.target.value : id,
                      ),
                    })
                  }
                />
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={t('Remove provider function')}
                  onClick={() =>
                    changeProfile({
                      ...profile,
                      providers: profile.providers.filter(
                        (_, i) => i !== index,
                      ),
                    })
                  }
                >
                  <X className="size-4" aria-hidden />
                </Button>
              </div>
            ))}
            <div className="space-y-2">
              <Label htmlFor="external-result-filter">
                {t('Result filter function')}
              </Label>
              <Input
                id="external-result-filter"
                dir="ltr"
                list={listId}
                placeholder={t('Optional')}
                value={profile.filter}
                onChange={(event) =>
                  changeProfile({ ...profile, filter: event.target.value })
                }
              />
            </div>
            <datalist id={listId}>
              {functions.map((fn) => (
                <option key={fn.$id} value={fn.$id} label={fn.name} />
              ))}
            </datalist>
            <Button
              type="button"
              size="sm"
              variant="link"
              className="h-auto px-0"
              asChild
            >
              <Link to="/projects/$projectId/functions" params={{ projectId }}>
                {t('Open Functions')}{' '}
                <ArrowUpRight className="size-4" aria-hidden />
              </Link>
            </Button>
          </TabsContent>
        </Tabs>

        <div className="space-y-4">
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
              required
            />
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
              {t('Leave blank to use the result schema for provider items.')}
            </p>
          </div>
        </div>

        <details className="rounded-lg border border-border p-3 text-sm">
          <summary className="cursor-pointer font-medium">
            {t('Function payload and response')}
          </summary>
          <p className="mt-3 text-muted-foreground">
            {t(
              'Providers receive input, environment and endpointId. The filter also receives the combined data array.',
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
                  { id: 'hotel-1', name: 'Hotel', price: 120, currency: 'USD' },
                ],
              },
              null,
              2,
            )}
          </pre>
        </details>

        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            disabled={
              busy || !draft.id.trim() || !draft.name.trim() || !unsaved
            }
          >
            {saving ? t('Saving…') : t('Save changes')}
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

      {endpoint && (
        <div className="space-y-4 border-t border-border pt-5">
          <div className="space-y-2">
            <Label htmlFor="external-endpoint-url">{t('API URL')} · POST</Label>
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
                    .catch(() => toast.error(t('Could not copy the URL.')))
                }}
              >
                <Copy className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
          {environment === 'test' && !hasHotelTest && (
            <div className="space-y-3">
              <Label htmlFor="external-test-input">
                {t('Test request input')}
              </Label>
              <Textarea
                id="external-test-input"
                dir="ltr"
                rows={4}
                className="font-mono text-xs"
                value={testInput}
                onChange={(event) => setTestInput(event.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                disabled={
                  busy ||
                  unsaved ||
                  endpoint.configuration.test.providers.length === 0
                }
                onClick={runTest}
              >
                <FlaskConical className="size-4" aria-hidden />{' '}
                {testing ? t('Running test…') : t('Run test')}
              </Button>
              {testError && (
                <p role="alert" className="text-sm text-destructive">
                  {getErrorMessage(testError, t('The test request failed.'))}
                </p>
              )}
              {result && (
                <pre
                  role="status"
                  dir="ltr"
                  className="max-h-96 overflow-auto rounded-md bg-muted p-3 text-xs"
                >
                  {JSON.stringify(result, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
