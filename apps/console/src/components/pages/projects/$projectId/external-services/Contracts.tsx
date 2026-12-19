import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Link } from '@tanstack/react-router'
import { EXTERNAL_SERVICES_API_ID } from '@/lib/api-explorer/external-services-spec'
import {
  contractOverviewId,
  sectionContractDocumentationKey,
  sectionContractOperationId,
} from '@/lib/api-explorer/project-external-services'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { sdk } from '@/lib/appwrite/sdk'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import type { ProviderMetrics } from './ContractProviderMetrics'
import { ContractProviders, type ContractProvider } from './ContractProviders'
import type { InputSchema } from './ExternalServiceTestPanel'
import type { ResultSchema, TestResponse } from './ExternalServiceTestResult'
import { SchemaEditor } from './SchemaEditor'

export type Operation = {
  id: string
  name: string
  inputSchema: InputSchema
  resultSchema: ResultSchema
}
type Contract = {
  id: string
  name: string
  operations: Operation[]
  providers?: ContractProvider[]
}
const emptySchema = JSON.stringify(
  { type: 'object', additionalProperties: false },
  null,
  2,
)

export function Contracts({
  projectId,
  sectionId,
  environment,
}: {
  projectId: string
  sectionId: string
  environment: 'test' | 'production'
}) {
  const t = useT()
  const client = sdk.forProject(projectId).project.client
  const base =
    client.config.endpoint +
    '/external-service-sections/' +
    encodeURIComponent(sectionId) +
    '/contracts'
  const cache = useQueryClient()
  const docsKey = sectionContractDocumentationKey(projectId)
  const queryKey = ['project', projectId, 'contracts', sectionId]
  const list = useQuery<{ contracts: Contract[] }>({
    queryKey,
    queryFn: () => client.call('get', new URL(base)),
  })
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState<string>()
  const [name, setName] = useState('')
  const create = useMutation({
    mutationFn: (): Promise<Contract> =>
      client.call(
        'post',
        new URL(base),
        { 'content-type': 'application/json' },
        { name: name.trim() },
      ),
    onSuccess: async (contract) => {
      cache.setQueryData<{ contracts: Contract[] }>(queryKey, (previous) => ({
        contracts: [
          ...(previous?.contracts ?? []),
          { ...contract, operations: [] },
        ],
      }))
      setSelected(contract.id)
      setName('')
      setCreating(false)
      await Promise.all([
        cache.invalidateQueries({ queryKey }),
        cache.invalidateQueries({ queryKey: docsKey }),
      ])
    },
  })
  const contract = list.data?.contracts.find((item) => item.id === selected)
  const [deletion, setDeletion] = useState<{
    contractId: string
    operationId?: string
  }>()
  const remove = useMutation({
    mutationFn: ({ contractId, operationId }: NonNullable<typeof deletion>) =>
      client.call(
        'delete',
        new URL(
          base +
            '/' +
            encodeURIComponent(contractId) +
            (operationId
              ? '/operations/' + encodeURIComponent(operationId)
              : ''),
        ),
      ),
    onSuccess: async (_, target) => {
      if (!target.operationId)
        setSelected((current) =>
          current === target.contractId ? undefined : current,
        )
      await Promise.all([
        cache.invalidateQueries({ queryKey }),
        cache.invalidateQueries({ queryKey: docsKey }),
      ])
      setDeletion(undefined)
    },
  })
  const deleteTitle = deletion?.operationId
    ? t('Delete operation')
    : t('Delete contract')
  const providerMetricsKey = [
    'project',
    projectId,
    'contract-provider-metrics',
    sectionId,
    contract?.id ?? '',
  ]
  const providersPath = contract
    ? base + '/' + encodeURIComponent(contract.id) + '/providers'
    : ''
  const operationsPath = contract
    ? base + '/' + encodeURIComponent(contract.id) + '/operations'
    : null
  return (
    <section className="space-y-4" aria-label={t('Contracts')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t('Contracts')}</h2>
        {!creating && (
          <Button
            type="button"
            disabled={!list.isSuccess}
            onClick={() => {
              create.reset()
              setCreating(true)
            }}
          >
            {t('New contract')}
          </Button>
        )}
      </div>
      {creating && (
        <form
          className="space-y-3 rounded-xl border border-border p-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (name.trim() && !create.isPending) create.mutate()
          }}
        >
          <label className="grid gap-2">
            {t('Contract name')}
            <Input
              autoFocus
              required
              maxLength={128}
              value={name}
              disabled={create.isPending}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          {create.error && (
            <p role="alert" className="text-sm text-destructive">
              {getErrorMessage(create.error)}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!name.trim() || create.isPending}>
              {t('Create contract')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={create.isPending}
              onClick={() => setCreating(false)}
            >
              {t('Cancel')}
            </Button>
          </div>
        </form>
      )}
      {list.isPending && <p role="status">{t('Loading contracts…')}</p>}
      {list.error && (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(list.error)}
        </p>
      )}
      {list.isSuccess && !list.data.contracts.length && !creating && (
        <p className="rounded-lg border border-dashed border-border p-5 text-muted-foreground">
          {t('No contracts yet')}
        </p>
      )}
      {!!list.data?.contracts.length && (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {list.data.contracts.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={selected === item.id}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-start hover:bg-muted aria-pressed:bg-muted"
                onClick={() => setSelected(item.id)}
              >
                <bdi className="min-w-0 break-all font-medium">{item.name}</bdi>
                <span className="shrink-0 text-sm text-muted-foreground">
                  {item.operations.length} {t('Operations')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {contract && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="min-w-0 break-all font-semibold">
            <bdi>{contract.name}</bdi>
          </h3>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link
                to="/projects/$projectId/playground"
                params={{ projectId }}
                search={{
                  service: EXTERNAL_SERVICES_API_ID,
                  operation: contractOverviewId(contract.id, environment),
                }}
              >
                {t('Contract documentation')}
              </Link>
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                remove.reset()
                setDeletion({ contractId: contract.id })
              }}
            >
              {t('Delete contract')}
            </Button>
          </div>
        </div>
      )}
      {contract && operationsPath && (
        <Operations
          key={'operations-' + contract.id}
          operations={contract.operations}
          projectId={projectId}
          environment={environment}
          onDelete={(operationId) => {
            remove.reset()
            setDeletion({ contractId: contract.id, operationId })
          }}
          save={async (body, operationId) => {
            const operation = (await client.call(
              operationId ? 'put' : 'post',
              new URL(
                operationId
                  ? operationsPath + '/' + encodeURIComponent(operationId)
                  : operationsPath,
              ),
              { 'content-type': 'application/json' },
              operationId
                ? {
                    inputSchema: body.inputSchema,
                    resultSchema: body.resultSchema,
                  }
                : body,
            )) as Operation
            cache.setQueryData<{ contracts: Contract[] }>(
              queryKey,
              (previous) => ({
                contracts: (previous?.contracts ?? []).map((item) =>
                  item.id === contract.id
                    ? {
                        ...item,
                        operations: operationId
                          ? item.operations.map((saved) =>
                              saved.id === operationId ? operation : saved,
                            )
                          : [...item.operations, operation],
                      }
                    : item,
                ),
              }),
            )
            void cache.invalidateQueries({ queryKey })
            void cache.invalidateQueries({ queryKey: docsKey })
          }}
        />
      )}
      {contract && operationsPath && (
        <ContractProviders
          key={'providers-' + contract.id}
          projectId={projectId}
          operations={contract.operations}
          providers={contract.providers ?? []}
          environment={environment}
          metricsKey={providerMetricsKey}
          setEnabled={async (providerId, enabled) => {
            const provider: ContractProvider = await client.call(
              'patch',
              new URL(
                providersPath +
                  '/' +
                  encodeURIComponent(providerId) +
                  '/status',
              ),
              { 'content-type': 'application/json' },
              { enabled },
            )
            await cache.cancelQueries({ queryKey, exact: true })
            cache.setQueryData<{ contracts: Contract[] }>(
              queryKey,
              (current) =>
                current && {
                  contracts: current.contracts.map((item) =>
                    item.id === contract.id && item.providers
                      ? {
                          ...item,
                          providers: item.providers.map((saved) =>
                            saved.id === provider.id
                              ? { ...saved, enabled: provider.enabled }
                              : saved,
                          ),
                        }
                      : item,
                  ),
                },
            )
            await Promise.all([
              cache.invalidateQueries({ queryKey }),
              cache.invalidateQueries({ queryKey: docsKey }),
            ])
          }}
          readMetrics={(providerId, operationId): Promise<ProviderMetrics> => {
            const url = new URL(
              providersPath + '/' + encodeURIComponent(providerId) + '/metrics',
            )
            url.searchParams.set('operationId', operationId)
            return client.call('get', url)
          }}
          remove={async (providerId) => {
            await client.call(
              'delete',
              new URL(providersPath + '/' + encodeURIComponent(providerId)),
            )
            await Promise.all([
              cache.invalidateQueries({ queryKey }),
              cache.invalidateQueries({ queryKey: docsKey }),
            ])
            cache.removeQueries({
              queryKey: [...providerMetricsKey, providerId],
            })
          }}
          execute={async (
            providerId,
            operationId,
            input,
          ): Promise<TestResponse> => {
            try {
              return await client.call(
                'post',
                new URL(
                  operationsPath +
                    '/' +
                    encodeURIComponent(operationId) +
                    '/' +
                    environment,
                ),
                { 'content-type': 'application/json' },
                { providerId, input },
              )
            } finally {
              void cache.invalidateQueries({
                queryKey: [...providerMetricsKey, providerId, operationId],
              })
            }
          }}
          save={async (provider, providerId) => {
            await client.call(
              'post',
              new URL(providersPath),
              { 'content-type': 'application/json' },
              { ...provider, providerId },
            )
            await Promise.all([
              cache.invalidateQueries({ queryKey }),
              cache.invalidateQueries({ queryKey: docsKey }),
            ])
          }}
        />
      )}
      <AlertDialog
        open={Boolean(deletion)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeletion(undefined)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{deleteTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {deletion?.operationId
                ? t(
                    'This deletes the operation and removes its provider mappings.',
                  )
                : t(
                    'This deletes the contract, its operations, and its provider mappings.',
                  )}{' '}
              {t('The connected Functions are kept.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {remove.error && (
            <p role="alert" className="text-sm text-destructive">
              {getErrorMessage(remove.error)}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              {t('Cancel')}
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                if (deletion) remove.mutate(deletion)
              }}
            >
              {deleteTitle}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

function Operations({
  operations,
  projectId,
  environment,
  onDelete,
  save,
}: {
  operations: Operation[]
  projectId: string
  environment: 'test' | 'production'
  onDelete: (operationId: string) => void
  save: (
    body: {
      name: string
      inputSchema: object
      resultSchema: object
    },
    operationId?: string,
  ) => Promise<void>
}) {
  const t = useT()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<string>()
  const editorRef = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (adding && editing) editorRef.current?.scrollIntoView({ block: 'start' })
  }, [adding, editing])
  const [name, setName] = useState('')
  const [input, setInput] = useState(emptySchema)
  const [output, setOutput] = useState(emptySchema)
  const create = useMutation({
    mutationFn: async () => {
      let inputSchema: object
      let resultSchema: object
      try {
        inputSchema = JSON.parse(input)
        resultSchema = JSON.parse(output)
      } catch {
        throw new Error(t('Enter valid JSON for both schemas.'))
      }
      await save({ name: name.trim(), inputSchema, resultSchema }, editing)
    },
    onSuccess: () => {
      setAdding(false)
      setEditing(undefined)
      setName('')
      setInput(emptySchema)
      setOutput(emptySchema)
    },
  })
  function openEditor(operation?: Operation) {
    create.reset()
    setEditing(operation?.id)
    setName(operation?.name ?? '')
    setInput(
      operation ? JSON.stringify(operation.inputSchema, null, 2) : emptySchema,
    )
    setOutput(
      operation ? JSON.stringify(operation.resultSchema, null, 2) : emptySchema,
    )
    setAdding(true)
  }
  return (
    <section
      className="space-y-3 rounded-xl border border-border p-4"
      aria-label={t('Operations')}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">{t('Operations')}</h3>
        {!adding && (
          <Button type="button" variant="outline" onClick={() => openEditor()}>
            {t('Add operation')}
          </Button>
        )}
      </div>
      {adding && (
        <form
          ref={editorRef}
          className="grid scroll-mt-4 gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (!create.isPending) create.mutate()
          }}
        >
          <fieldset className="grid min-w-0 gap-4" disabled={create.isPending}>
            <label className="grid gap-2">
              {t('Operation name')}
              <Input
                autoFocus={!editing}
                readOnly={Boolean(editing)}
                dir="ltr"
                required
                maxLength={36}
                pattern="[A-Za-z][A-Za-z0-9_\-]{0,35}"
                placeholder="search"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <div className="space-y-2">
              <h4 className="text-sm font-medium">
                {t('Request input schema')}
              </h4>
              <SchemaEditor
                id="contract-operation-input"
                value={input}
                change={setInput}
                closed
              />
            </div>
            <div className="space-y-2">
              <h4 className="text-sm font-medium">{t('Result item schema')}</h4>
              <SchemaEditor
                id="contract-operation-result"
                value={output}
                change={setOutput}
                closed
                output
              />
            </div>
          </fieldset>
          {create.error && (
            <p role="alert" className="text-sm text-destructive">
              {getErrorMessage(create.error)}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!name.trim() || create.isPending}>
              {t('Save operation')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={create.isPending}
              onClick={() => setAdding(false)}
            >
              {t('Cancel')}
            </Button>
          </div>
        </form>
      )}
      {!operations.length && !adding && (
        <p className="text-sm text-muted-foreground">
          {t('No operations yet')}
        </p>
      )}
      {operations.map((operation) => (
        <details
          key={operation.id}
          className="rounded-lg border border-border px-3 py-2"
        >
          <summary className="cursor-pointer">
            <bdi>{operation.name}</bdi>
          </summary>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={adding}
              onClick={() => openEditor(operation)}
            >
              {t('Edit operation schemas')}
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link
                to="/projects/$projectId/playground"
                params={{ projectId }}
                search={{
                  service: EXTERNAL_SERVICES_API_ID,
                  operation: sectionContractOperationId(
                    operation.id,
                    environment,
                  ),
                }}
              >
                {t('View in Playground')}
              </Link>
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={adding}
              onClick={() => onDelete(operation.id)}
            >
              {t('Delete operation')}
            </Button>
          </div>
          {(
            [
              ['Request input schema', operation.inputSchema],
              ['Result item schema', operation.resultSchema],
            ] as const
          ).map(([label, schema]) => (
            <div key={label} className="mt-3 space-y-1">
              <h4 className="text-sm font-medium">{t(label)}</h4>
              <pre
                dir="ltr"
                className="max-h-60 overflow-auto rounded-md bg-muted p-3 text-xs"
              >
                {JSON.stringify(schema, null, 2)}
              </pre>
            </div>
          ))}
        </details>
      ))}
    </section>
  )
}
