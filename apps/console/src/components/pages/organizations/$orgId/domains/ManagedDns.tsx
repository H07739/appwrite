import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useT } from '@/lib/i18n/translate'
import {
  organizationDnsQueryOptions,
  updateOrganizationDnsRecord,
  type ManagedDnsRecord,
} from '@/lib/react-query/hooks/organization-domain'
import { getErrorMessage } from '@/lib/utils/error-formatting'

export function ManagedDns({
  orgId,
  domain,
}: {
  orgId: string
  domain: string
}) {
  const t = useT()
  const queryClient = useQueryClient()
  const [offset, setOffset] = useState(0)
  const [previous, setPrevious] = useState<ManagedDnsRecord>()
  const [draft, setDraft] = useState<ManagedDnsRecord>()
  const [removing, setRemoving] = useState<ManagedDnsRecord>()
  const records = useQuery(organizationDnsQueryOptions(orgId, offset))
  const state = records.data
  const update = useMutation({
    mutationFn: ({
      operation,
      record,
    }: {
      operation: 'save' | 'replace' | 'delete'
      record: ManagedDnsRecord
    }) =>
      updateOrganizationDnsRecord(
        orgId,
        operation,
        record,
        operation === 'replace' ? previous : undefined,
      ),
    onError: () =>
      queryClient.invalidateQueries({ queryKey: ['organization-dns', orgId] }),
    onSuccess: async (_, { operation }) => {
      setDraft(undefined)
      setRemoving(undefined)
      if (
        operation === 'delete' &&
        state?.available &&
        state.records.length === 1 &&
        offset > 0
      ) {
        setOffset(offset - state.limit)
      }
      await queryClient.invalidateQueries({
        queryKey: ['organization-dns', orgId],
      })
    },
  })

  if (
    records.isPending ||
    (!state &&
      records.error &&
      'code' in records.error &&
      records.error.code === 401)
  ) {
    return null
  }

  const newRecord = (type = 'A'): ManagedDnsRecord => ({
    type,
    name: '',
    ttl: 3600,
    ...(type === 'CAA' ? { value: '' } : {}),
    ...(['SVCB', 'HTTPS'].includes(type) ? { svcParams: '' } : {}),
  })
  const open = (record?: ManagedDnsRecord) => {
    update.reset()
    setPrevious(record)
    setDraft(record ? { ...record } : newRecord())
  }
  const active = state?.available && state.zone === domain
  const fields = active && draft ? (state.fields[draft.type] ?? []) : []
  const error = update.error ?? records.error

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">{t('DNS Records')}</h2>
          {active && (
            <p className="text-sm text-muted-foreground">
              <bdi>{state.zone}</bdi> · Spaceship
            </p>
          )}
        </div>
        {active && <Button onClick={() => open()}>{t('Add record')}</Button>}
      </header>
      {state && !active && (
        <p className="text-sm text-muted-foreground">
          {t(
            'Connect Spaceship DNS in the server configuration to manage DNS records here.',
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(error)}
        </p>
      )}
      {active && state.records.length === 0 && (
        <p className="text-sm text-muted-foreground">{t('No DNS records')}</p>
      )}
      {active && state.records.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                {[t('Type'), t('Name'), t('Value'), 'TTL'].map((label) => (
                  <th className="p-2 text-start font-medium" key={label}>
                    {label}
                  </th>
                ))}
                <th className="p-2">
                  <span className="sr-only">{t('Actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {state.records.map((record) => {
                const values = (state.fields[record.type] ?? [])
                  .map((field) => record[field.replace(/\?$/, '')])
                  .filter(
                    (value) =>
                      typeof value === 'string' || typeof value === 'number',
                  )
                const editable =
                  record.group?.type === 'custom' && !!state.fields[record.type]
                return (
                  <tr
                    key={JSON.stringify([
                      record.type,
                      record.name,
                      values,
                      record.group,
                    ])}
                    className="border-b"
                  >
                    <td className="p-2">{record.type}</td>
                    <td className="p-2 font-mono">
                      <bdi>{record.name}</bdi>
                    </td>
                    <td className="max-w-xs break-all p-2 font-mono">
                      <bdi>{values.join(' ') || '—'}</bdi>
                    </td>
                    <td className="p-2">{record.ttl ?? '—'}</td>
                    <td className="p-2">
                      {editable && (
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => open(record)}
                          >
                            {t('Edit record')}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              update.reset()
                              setRemoving(record)
                            }}
                          >
                            {t('Delete')}
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {active && state.total > state.limit && (
        <div className="flex items-center justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={offset === 0}
            onClick={() => setOffset(offset - state.limit)}
          >
            {t('Previous')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={offset + state.limit >= state.total}
            onClick={() => setOffset(offset + state.limit)}
          >
            {t('Next')}
          </Button>
        </div>
      )}

      {active && draft && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !update.isPending) setDraft(undefined)
          }}
        >
          <DialogContent className="max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {previous ? t('Edit record') : t('Add record')}
              </DialogTitle>
              <DialogDescription>
                <bdi>{state.zone}</bdi>
              </DialogDescription>
            </DialogHeader>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault()
                if (!update.isPending)
                  update.mutate({
                    operation: previous ? 'replace' : 'save',
                    record: draft,
                  })
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="managed-dns-type">{t('Type')}</Label>
                <select
                  id="managed-dns-type"
                  className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                  value={draft.type}
                  onChange={(event) => setDraft(newRecord(event.target.value))}
                >
                  {Object.keys(state.fields).map((type) => (
                    <option key={type}>{type}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="managed-dns-name">{t('Name')}</Label>
                <Input
                  id="managed-dns-name"
                  dir="ltr"
                  placeholder="web"
                  required
                  value={draft.name}
                  onChange={(event) =>
                    setDraft({ ...draft, name: event.target.value })
                  }
                />
              </div>
              {fields.map((field) => {
                const name = field.replace(/\?$/, '')
                const numeric =
                  state.numberFields.includes(name) ||
                  (draft.type === 'SRV' && name === 'port')
                return (
                  <div className="space-y-1.5" key={field}>
                    <Label htmlFor={'managed-dns-' + name}>
                      {fields.length === 1 ? t('Value') : name}
                    </Label>
                    <Input
                      id={'managed-dns-' + name}
                      dir="ltr"
                      type={numeric ? 'number' : 'text'}
                      required={
                        !field.endsWith('?') &&
                        name !== 'svcParams' &&
                        !(draft.type === 'CAA' && name === 'value')
                      }
                      value={String(draft[name] ?? '')}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          [name]:
                            numeric && event.target.value !== ''
                              ? Number(event.target.value)
                              : event.target.value,
                        })
                      }
                    />
                  </div>
                )
              })}
              <div className="space-y-1.5">
                <Label htmlFor="managed-dns-ttl">TTL</Label>
                <Input
                  id="managed-dns-ttl"
                  type="number"
                  dir="ltr"
                  min={60}
                  max={3600}
                  required
                  value={draft.ttl ?? 3600}
                  onChange={(event) =>
                    setDraft({ ...draft, ttl: Number(event.target.value) })
                  }
                />
              </div>
              {update.error && (
                <p role="alert" className="text-sm text-destructive">
                  {getErrorMessage(update.error)}
                </p>
              )}
              <DialogFooter>
                <Button
                  variant="outline"
                  type="button"
                  disabled={update.isPending}
                  onClick={() => setDraft(undefined)}
                >
                  {t('Cancel')}
                </Button>
                <Button type="submit" disabled={update.isPending}>
                  {t('Save')}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {removing && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !update.isPending) setRemoving(undefined)
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('Delete DNS record')}</DialogTitle>
              <DialogDescription>
                <bdi>
                  {removing.type} {removing.name}
                </bdi>
                {' · '}
                {t('This change can affect services using the record.')}
              </DialogDescription>
            </DialogHeader>
            {update.error && (
              <p role="alert" className="text-sm text-destructive">
                {getErrorMessage(update.error)}
              </p>
            )}
            <DialogFooter>
              <Button
                variant="outline"
                disabled={update.isPending}
                onClick={() => setRemoving(undefined)}
              >
                {t('Cancel')}
              </Button>
              <Button
                variant="destructive"
                disabled={update.isPending}
                onClick={() =>
                  update.mutate({ operation: 'delete', record: removing })
                }
              >
                {t('Delete')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  )
}
