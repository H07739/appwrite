import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useT } from '@/lib/i18n/translate'
import { fetchProjectFunctions } from '@/lib/react-query/hooks/functions'
import { getErrorMessage } from '@/lib/utils/error-formatting'

export type ContractProvider = {
  id: string
  name: string
  bindings: Record<string, string>
}

export function ContractProviders({
  projectId,
  operations,
  providers,
  save,
}: {
  projectId: string
  operations: { id: string; name: string }[]
  providers: ContractProvider[]
  save: (provider: Omit<ContractProvider, 'id'>, id?: string) => Promise<void>
}) {
  const t = useT()
  const [draft, setDraft] = useState<ContractProvider>()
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
        (fn) => fn.enabled && fn.deploymentId && fn.runtime.startsWith('node-'),
      )
    },
  })
  const choices = functions.data ?? []
  const mutation = useMutation({
    mutationFn: ({ id, name, bindings }: ContractProvider) =>
      save(
        {
          name: name.trim(),
          bindings: Object.fromEntries(
            operations.map(({ id }) => [id, bindings[id]]),
          ),
        },
        id || undefined,
      ),
    onSuccess: () => setDraft(undefined),
  })
  const complete =
    Boolean(draft?.name.trim()) &&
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
              setDraft({ id: '', name: '', bindings: {} })
            }}
          >
            {t('Add contract provider')}
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {t(
          operations.length
            ? 'Assign an active Node.js function to every operation.'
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
            {functions.isSuccess && !choices.length && (
              <p role="status" className="text-sm text-muted-foreground">
                {t(
                  'Deploy a Node.js function in Functions to make it available here.',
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
                  <option value="">{t('Choose a Node.js function')}</option>
                  {choices.map((fn) => (
                    <option key={fn.$id} value={fn.$id}>
                      {fn.name} ({fn.$id})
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
      {providers.map((provider) => (
        <div
          key={provider.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3"
        >
          <div className="grid min-w-0 gap-1">
            <bdi className="break-all font-medium">{provider.name}</bdi>
            <code
              dir="ltr"
              className="break-all text-start text-xs text-muted-foreground"
            >
              {provider.id}
            </code>
            {operations.some(({ id }) => !provider.bindings[id]) && (
              <span className="text-sm text-destructive">
                {t('This provider needs a function for a new operation.')}
              </span>
            )}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={Boolean(draft)}
            onClick={() => {
              mutation.reset()
              setDraft(provider)
            }}
          >
            {t('Edit contract provider')}
          </Button>
        </div>
      ))}
    </section>
  )
}
