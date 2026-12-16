import { useId, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import type { ExternalServiceEndpoint } from './ExternalServices'

type Grant = {
  endpointId: string
  environment: 'test' | 'production'
  functionId: string
}
type Variable = { key: string; access: Grant[] }
const environments = ['test', 'production'] as const

function grantKey(grant: Grant): string {
  return [grant.endpointId, grant.environment, grant.functionId].join(':')
}

export function ExternalServiceVariables({
  projectId,
  apiBase,
  service,
  operations,
  functions,
}: {
  projectId: string
  apiBase: string
  service: ExternalServiceEndpoint
  operations: ExternalServiceEndpoint[]
  functions: { $id: string; name: string }[]
}) {
  const t = useT()
  const queryClient = useQueryClient()
  const client = sdk.forProject(projectId).project.client
  const base = apiBase + '/' + encodeURIComponent(service.id) + '/variables'
  const queryKey = [
    'project',
    projectId,
    'external-service-variables',
    service.id,
  ]
  const [draft, setDraft] = useState<Variable>()
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const fieldId = useId()
  const query = useQuery<{ variables: Variable[] }>({
    queryKey,
    queryFn: () => client.call('get', new URL(base)),
  })
  const save = useMutation({
    mutationFn: (variable: Variable): Promise<Variable> =>
      client.call(
        'put',
        new URL(base + '/' + encodeURIComponent(variable.key)),
        { 'content-type': 'application/json' },
        { value: value || undefined, permissions: { access: variable.access } },
      ),
    onSuccess: async () => {
      closeEditor()
      await queryClient.invalidateQueries({ queryKey })
    },
  })
  const remove = useMutation({
    mutationFn: (key: string) =>
      client.call('delete', new URL(base + '/' + encodeURIComponent(key))),
    onSuccess: async () => {
      closeEditor()
      await queryClient.invalidateQueries({ queryKey })
    },
  })
  const targets = [service, ...operations]
  const grants = targets.flatMap((target) =>
    environments.flatMap((environment) =>
      target.configuration[environment].providers.map((functionId) => ({
        endpointId: target.id,
        environment,
        functionId,
      })),
    ),
  )
  const permitted = new Set(grants.map(grantKey))
  const selected = new Set(draft?.access.map(grantKey))
  const names = new Map(functions.map((item) => [item.$id, item.name]))
  const busy = save.isPending || remove.isPending

  function closeEditor() {
    setValue('')
    setDraft(undefined)
    setDeleteOpen(false)
  }

  function openEditor(variable?: Variable) {
    save.reset()
    remove.reset()
    setEditing(!!variable)
    setValue('')
    setDraft(
      variable
        ? {
            ...variable,
            access: variable.access.filter((grant) =>
              permitted.has(grantKey(grant)),
            ),
          }
        : { key: '', access: [] },
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {t(
            'Choose which provider can read each variable for a specific operation and environment.',
          )}
        </p>
        <Button
          type="button"
          disabled={busy || query.isPending}
          onClick={() => openEditor()}
        >
          {t('Add variable')}
        </Button>
      </div>
      {query.isPending && <p role="status">{t('Loading…')}</p>}
      {query.isError && (
        <p role="alert">{t('Could not load service variables.')}</p>
      )}
      {!query.isPending && !query.isError && !query.data?.variables.length && (
        <p className="text-sm text-muted-foreground">
          {t('No service variables yet.')}
        </p>
      )}
      {!!query.data?.variables.length && (
        <ul className="divide-y rounded-lg border">
          {query.data.variables.map((variable) => (
            <li
              key={variable.key}
              className="flex items-center justify-between gap-3 p-3"
            >
              <code dir="ltr" className="break-all text-sm">
                {variable.key}
              </code>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => openEditor(variable)}
              >
                {t('Edit')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {draft && (
        <form
          className="space-y-4 rounded-lg border p-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (!busy) save.mutate(draft)
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={fieldId + '-key'}>{t('Variable name')}</Label>
              <Input
                id={fieldId + '-key'}
                dir="ltr"
                required
                readOnly={editing}
                disabled={busy}
                pattern="[a-zA-Z_][a-zA-Z0-9_]*"
                maxLength={128}
                value={draft.key}
                onChange={(event) =>
                  setDraft({ ...draft, key: event.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={fieldId + '-value'}>{t('Variable value')}</Label>
              <Input
                id={fieldId + '-value'}
                type="password"
                autoComplete="new-password"
                dir="ltr"
                required={!editing}
                disabled={busy}
                maxLength={4096}
                placeholder={
                  editing
                    ? t('Leave blank to keep the current value')
                    : undefined
                }
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
            </div>
          </div>
          <fieldset className="space-y-3" disabled={busy}>
            <legend className="mb-2 text-sm font-medium">
              {t('Allowed providers')}
            </legend>
            {grants.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {t('Set up providers before granting access.')}
              </p>
            )}
            {targets.map((target) => {
              const options = grants.filter(
                (grant) => grant.endpointId === target.id,
              )
              if (!options.length) return null
              const groupId = fieldId + '-group-' + target.id
              const allSelected = options.every((grant) =>
                selected.has(grantKey(grant)),
              )
              const someSelected = options.some((grant) =>
                selected.has(grantKey(grant)),
              )
              return (
                <div
                  key={target.id}
                  className="space-y-2 rounded-lg border p-3"
                >
                  <p className="text-sm font-medium">{target.name}</p>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={groupId}
                      checked={
                        allSelected || (someSelected ? 'indeterminate' : false)
                      }
                      onCheckedChange={(checked) => {
                        const otherOperations = draft.access.filter(
                          (grant) => grant.endpointId !== target.id,
                        )
                        setDraft({
                          ...draft,
                          access:
                            checked === true
                              ? [...otherOperations, ...options]
                              : otherOperations,
                        })
                      }}
                    />
                    <Label htmlFor={groupId}>
                      {t('All current providers in both environments')}
                    </Label>
                  </div>
                  {options.map((grant) => {
                    const key = grantKey(grant)
                    const optionId = fieldId + '-' + key
                    return (
                      <div key={key} className="flex items-center gap-2">
                        <Checkbox
                          id={optionId}
                          checked={selected.has(key)}
                          onCheckedChange={(checked) =>
                            setDraft({
                              ...draft,
                              access:
                                checked === true
                                  ? [...draft.access, grant]
                                  : draft.access.filter(
                                      (item) => grantKey(item) !== key,
                                    ),
                            })
                          }
                        />
                        <Label
                          htmlFor={optionId}
                          className="flex flex-wrap gap-2"
                        >
                          <bdi>
                            {names.get(grant.functionId) ?? grant.functionId}
                          </bdi>
                          <span className="text-muted-foreground">
                            {grant.environment === 'test'
                              ? t('Test')
                              : t('Production')}
                          </span>
                        </Label>
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} type="submit">
              {t('Save changes')}
            </Button>
            <Button
              disabled={busy}
              type="button"
              variant="ghost"
              onClick={closeEditor}
            >
              {t('Cancel')}
            </Button>
            {editing && (
              <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
                <AlertDialogTrigger asChild>
                  <Button disabled={busy} type="button" variant="outline">
                    {t('Delete variable')}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t('Delete variable')}</AlertDialogTitle>
                    <AlertDialogDescription>
                      {t('This action cannot be undone.')}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t('Cancel')}</AlertDialogCancel>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => {
                        setDeleteOpen(false)
                        remove.mutate(draft.key)
                      }}
                    >
                      {t('Delete')}
                    </Button>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
        </form>
      )}
      {save.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t('Could not save the service variable.')}
        </p>
      )}
      {remove.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t('Could not delete the service variable.')}
        </p>
      )}
    </div>
  )
}
