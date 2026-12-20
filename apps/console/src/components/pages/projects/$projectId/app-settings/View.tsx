import { AudienceUsers } from './AudienceUsers'
import { RefreshInterval, type RefreshSettings } from './RefreshInterval'
import { ConfigTransfer } from './ConfigTransfer'
import { BannerFields } from './BannerFields'
import {
  bannerExample,
  bannerKey,
  defaultBanner,
  parseBanner,
  validBanner,
} from './banner'
import { useState } from 'react'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { sdk } from '@/lib/appwrite/sdk'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import {
  configTypes,
  initialConfigValue,
  validConfigKey,
  validateConfigValue,
  type ConfigType,
} from './values'

const audiences = {
  'signed-in': 'All signed-in users',
  guests: 'Visitors who are not signed in',
  everyone: 'Everyone',
  users: 'Specific users',
  teams: 'Specific teams',
} as const

type Audience = keyof typeof audiences

function isTargeted(audience: Audience) {
  return audience === 'users' || audience === 'teams'
}

type EntryFields = {
  key: string
  type: ConfigType
  value: string
  enabled: boolean
  audience: Audience
  audienceIds: string[]
}
type Entry = EntryFields & { revision: number; updatedAt: string }
type Entries = { entries: Entry[]; settings: RefreshSettings }
type Draft = { fields: EntryFields; existing?: Entry; bannerForm?: boolean }

const typeLabels: Record<ConfigType, string> = {
  string: 'Text value',
  boolean: 'Boolean value',
  number: 'Numeric value',
  json: 'JSON value',
}
const valueErrorLabels = {
  boolean: 'Select true or false.',
  number: 'Enter a finite number.',
  json: 'Enter valid JSON.',
  tooLarge: 'Use a value of 4 KiB or less.',
}
const newFields: EntryFields = {
  key: '',
  type: 'string',
  value: '',
  enabled: false,
  audience: 'signed-in',
  audienceIds: [],
}
const selectClass =
  'min-h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-ring'

function isConflict(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 409
}

export function View({ projectId }: { projectId: string }) {
  const t = useT()
  const client = sdk.forProject(projectId).project.client
  const endpoint = client.config.endpoint + '/remote-config'
  const entriesPath = endpoint + '/entries'
  const queryKey = ['project', projectId, 'app-settings']
  const cache = useQueryClient()
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState<Draft>()
  const [deleting, setDeleting] = useState<Entry>()
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed'>()
  const list = useQuery<Entries>({
    queryKey,
    queryFn: () => client.call('get', new URL(entriesPath)),
  })

  function entryUrl(key: string) {
    return new URL(entriesPath + '/' + encodeURIComponent(key))
  }

  const headers = { 'content-type': 'application/json' }
  function createDisabled(
    { key, type, value }: Pick<EntryFields, 'key' | 'type' | 'value'>,
    audience: Audience = 'signed-in',
    audienceIds: string[] = [],
  ): Promise<Entry> {
    return client.call('post', new URL(entriesPath), headers, {
      key,
      type,
      value,
      enabled: false,
      audience,
      audienceIds,
    })
  }
  const save = useMutation({
    mutationFn: ({ fields, existing }: Draft): Promise<Entry> => {
      const { type, value, enabled, audience, audienceIds } = fields
      return existing
        ? client.call('put', entryUrl(existing.key), headers, {
            revision: existing.revision,
            type,
            value,
            enabled,
            audience,
            audienceIds,
          })
        : createDisabled(fields, audience, audienceIds)
    },
    onSuccess: async (entry, { existing }) => {
      await cache.cancelQueries({ queryKey })
      cache.setQueryData<Entries>(
        queryKey,
        (previous) =>
          previous && {
            ...previous,
            entries: existing
              ? previous.entries.map((item) =>
                  item.key === entry.key ? entry : item,
                )
              : [...previous.entries, entry],
          },
      )
      setDraft(undefined)
      await cache.invalidateQueries({ queryKey })
    },
    onError: (error, { existing }) => {
      if (existing && isConflict(error))
        return cache.invalidateQueries({ queryKey })
    },
  })
  const remove = useMutation({
    mutationFn: (entry: Entry) =>
      client.call('delete', entryUrl(entry.key), headers, {
        revision: entry.revision,
      }),
    onSuccess: async (_, entry) => {
      await cache.cancelQueries({ queryKey })
      cache.setQueryData<Entries>(
        queryKey,
        (previous) =>
          previous && {
            ...previous,
            entries: previous.entries.filter((item) => item.key !== entry.key),
          },
      )
      setDeleting(undefined)
      await cache.refetchQueries({ queryKey })
    },
    onError: (error) => {
      if (isConflict(error)) return cache.invalidateQueries({ queryKey })
    },
  })

  const entries = list.data?.entries ?? []
  const announcement = entries.find((entry) => entry.key === bannerKey)
  const supportsBanner =
    announcement?.type === 'json' && Boolean(parseBanner(announcement.value))
  const banner = draft?.bannerForm ? parseBanner(draft.fields.value) : undefined
  const bannerInvalid = banner && !validBanner(banner)
  const draftStale = !!(
    draft?.existing &&
    list.data &&
    entries.find((item) => item.key === draft.existing?.key)?.revision !==
      draft.existing.revision
  )
  const deletionStale = !!(
    deleting &&
    list.data &&
    entries.find((item) => item.key === deleting.key)?.revision !==
      deleting.revision
  )
  const staleMessage = t(
    'This entry changed. Reopen it to use the latest version.',
  )
  const errorKey =
    draft && draft.fields.key !== '' && !validConfigKey(draft.fields.key)
  const invalidAudience =
    draft &&
    isTargeted(draft.fields.audience) &&
    (draft.fields.audienceIds.length === 0 ||
      draft.fields.audienceIds.length > 50 ||
      draft.fields.audienceIds.some(
        (id) => !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,35}$/.test(id),
      ))
  const valueError =
    draft && validateConfigValue(draft.fields.type, draft.fields.value)
  const busy = save.isPending || remove.isPending
  const saveConflict = Boolean(draft?.existing && isConflict(save.error))
  const visibleEntries = entries.filter(({ key }) =>
    key.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  )
  const sample = [
    'let intervalSeconds = 300;',
    'let timer;',
    'const controller = new AbortController();',
    '',
    'async function refreshAppSettings() {',
    '  try {',
    '    const response = await fetch(' + JSON.stringify(endpoint) + ', {',
    '      credentials: "include",',
    '      signal: controller.signal,',
    '      headers: { "X-Appwrite-Project": ' +
      JSON.stringify(projectId) +
      ' },',
    '    });',
    '    if (response.status === 401 || response.status === 403) {',
    '      stopAppSettings();',
    '      return;',
    '    }',
    '    if (!response.ok) throw new Error("Could not load app settings");',
    '    const { values, refreshIntervalSeconds } = await response.json();',
    '    if (Number.isInteger(refreshIntervalSeconds) &&',
    '        refreshIntervalSeconds >= 30 && refreshIntervalSeconds <= 86400) {',
    '      intervalSeconds = refreshIntervalSeconds;',
    '    }',
    '    // Apply values to your app. Use a default when a key is absent.',
    ...(supportsBanner
      ? ['', ...bannerExample.split('\n').map((line) => '    ' + line)]
      : []),
    '  } catch (error) {',
    '    if (!controller.signal.aborted) console.error(error);',
    '  } finally {',
    '    if (!controller.signal.aborted) {',
    '      timer = setTimeout(refreshAppSettings, intervalSeconds * 1000);',
    '    }',
    '  }',
    '}',
    '',
    'function stopAppSettings() {',
    '  controller.abort();',
    '  clearTimeout(timer);',
    '}',
    '',
    '// Call stopAppSettings() when closing the screen or signing out.',
    'void refreshAppSettings();',
  ].join('\n')

  async function copyExample() {
    try {
      await navigator.clipboard.writeText(sample)
      setCopyStatus('copied')
    } catch {
      setCopyStatus('failed')
    }
  }

  function openBanner() {
    if (announcement) {
      if (supportsBanner) openEditor(announcement)
      return
    }
    save.reset()
    setDraft({
      bannerForm: true,
      fields: {
        key: bannerKey,
        type: 'json',
        value: JSON.stringify(defaultBanner),
        enabled: false,
        audience: 'signed-in',
        audienceIds: [],
      },
    })
  }

  function openEditor(entry?: Entry) {
    save.reset()
    const fields = entry
      ? {
          key: entry.key,
          type: entry.type,
          value: entry.value,
          enabled: entry.enabled,
          audience: entry.audience,
          audienceIds: entry.audienceIds,
        }
      : { ...newFields }
    setDraft({
      fields,
      existing: entry,
      bannerForm: entry?.key === bannerKey && supportsBanner,
    })
  }

  return (
    <section
      className="mx-auto grid w-full max-w-7xl gap-4 p-4 sm:p-6"
      aria-label={t('App settings')}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{t('App settings')}</h1>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={list.isFetching || busy}
            onClick={() => void list.refetch()}
          >
            {t('Refresh')}
          </Button>
          <ConfigTransfer
            entries={entries}
            visible={visibleEntries}
            disabled={busy || !list.data}
            create={createDisabled}
            refresh={() => cache.invalidateQueries({ queryKey })}
          />
          {(!announcement || supportsBanner) && (
            <Button
              type="button"
              variant="outline"
              disabled={busy || !list.data}
              onClick={openBanner}
            >
              {t('App announcement')}
            </Button>
          )}
          <Button
            type="button"
            disabled={busy || !list.data}
            onClick={() => openEditor()}
          >
            {t('Add config entry')}
          </Button>
        </div>
      </header>
      <p className="text-sm text-muted-foreground">
        {t(
          'Published settings are visible to the selected audience. Keep secrets out of app settings.',
        )}
      </p>
      {list.data?.settings && (
        <RefreshInterval
          key={list.data.settings.revision}
          settings={list.data.settings}
          save={(settings) =>
            client.call(
              'put',
              new URL(endpoint + '/settings'),
              headers,
              settings,
            )
          }
        />
      )}
      <label className="grid w-full max-w-md gap-1 text-sm">
        {t('Search config keys')}
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {list.isPending && <p role="status">{t('Loading config entries…')}</p>}
      {list.error && (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(list.error)}
        </p>
      )}
      {list.data && !visibleEntries.length && (
        <p className="text-sm text-muted-foreground">
          {t('No matching config entries.')}
        </p>
      )}
      {visibleEntries.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {visibleEntries.map((entry) => (
            <li
              key={entry.key}
              className="flex min-w-0 flex-wrap items-center justify-between gap-3 p-3"
            >
              <div className="min-w-0 flex-1 space-y-1 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <code
                    id={'remote-config-key-' + entry.key}
                    className="break-all font-medium"
                    dir="ltr"
                  >
                    {entry.key}
                  </code>
                  <Badge variant="outline">{t(typeLabels[entry.type])}</Badge>
                  <Badge variant={entry.enabled ? 'active' : 'inactive'}>
                    {entry.enabled ? t('Enabled') : t('Disabled')}
                  </Badge>
                  <Badge variant="outline">
                    {t(audiences[entry.audience])}
                  </Badge>
                </div>
                <p className="truncate text-muted-foreground" dir="auto">
                  {entry.value || '—'}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  aria-describedby={'remote-config-key-' + entry.key}
                  onClick={() => openEditor(entry)}
                >
                  {t('Edit')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  aria-describedby={'remote-config-key-' + entry.key}
                  onClick={() => {
                    remove.reset()
                    setDeleting(entry)
                  }}
                >
                  {t('Delete')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <details className="space-y-3 rounded-lg border border-border p-4">
        <summary className="cursor-pointer font-medium">
          {t('Read app settings in your app')}
        </summary>
        <p className="text-sm text-muted-foreground">
          {t('Use this request to load settings for the current audience.')}
        </p>
        {supportsBanner && (
          <p className="text-sm">
            {t(
              'Add a container with id="app-announcement" to your page. The example displays the announcement on each fetch during its date range.',
            )}
          </p>
        )}
        <pre
          className="overflow-x-auto rounded-md bg-muted p-3 text-sm"
          dir="ltr"
        >
          <code>{sample}</code>
        </pre>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void copyExample()}
          >
            {t('Copy example')}
          </Button>
          {copyStatus === 'copied' && (
            <p role="status" className="text-sm">
              {t('Copied')}
            </p>
          )}
          {copyStatus === 'failed' && (
            <p role="alert" className="text-sm text-destructive">
              {t('Could not copy the example.')}
            </p>
          )}
        </div>
      </details>

      <Dialog
        open={Boolean(draft)}
        onOpenChange={(open) => {
          if (!open && !save.isPending) setDraft(undefined)
        }}
      >
        {draft && (
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {banner
                  ? t('App announcement')
                  : draft.existing
                    ? t('Edit config entry')
                    : t('Add config entry')}
              </DialogTitle>
              <DialogDescription>
                {draft.existing
                  ? t('Change the value or who can read this entry.')
                  : t('New entries start disabled.')}
              </DialogDescription>
            </DialogHeader>
            <form
              className="grid gap-4"
              onSubmit={(event) => {
                event.preventDefault()
                if (
                  validConfigKey(draft.fields.key) &&
                  !valueError &&
                  !invalidAudience &&
                  !bannerInvalid &&
                  !draftStale &&
                  !saveConflict &&
                  !save.isPending
                )
                  save.mutate(draft)
              }}
            >
              <fieldset className="grid gap-3" disabled={save.isPending}>
                {banner ? (
                  <BannerFields
                    banner={banner}
                    onChange={(next) =>
                      setDraft({
                        ...draft,
                        fields: {
                          ...draft.fields,
                          value: JSON.stringify(next),
                        },
                      })
                    }
                  />
                ) : (
                  <>
                    <label className="grid gap-1 text-sm">
                      {t('Config key')}
                      <Input
                        required
                        maxLength={64}
                        dir="ltr"
                        readOnly={Boolean(draft.existing)}
                        value={draft.fields.key}
                        aria-invalid={!!errorKey}
                        onInput={(event) =>
                          setDraft({
                            ...draft,
                            fields: {
                              ...draft.fields,
                              key: event.currentTarget.value,
                            },
                          })
                        }
                      />
                    </label>
                    {errorKey && (
                      <p role="alert" className="text-sm text-destructive">
                        {t(
                          'Start with an English letter and use only letters, numbers, or underscores.',
                        )}
                      </p>
                    )}
                    <label className="grid gap-1 text-sm">
                      {t('Type')}
                      <select
                        className={selectClass}
                        value={draft.fields.type}
                        onChange={(event) => {
                          const type = event.target.value as ConfigType
                          setDraft({
                            ...draft,
                            fields: {
                              ...draft.fields,
                              type,
                              value: initialConfigValue(type),
                            },
                          })
                        }}
                      >
                        {configTypes.map((type) => (
                          <option key={type} value={type}>
                            {t(typeLabels[type])}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm">
                      {t('Value')}
                      {draft.fields.type === 'boolean' ? (
                        <select
                          className={selectClass}
                          value={draft.fields.value}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              fields: {
                                ...draft.fields,
                                value: event.target.value,
                              },
                            })
                          }
                        >
                          <option value="true">{t('True')}</option>
                          <option value="false">{t('False')}</option>
                        </select>
                      ) : draft.fields.type === 'json' ||
                        draft.fields.type === 'string' ? (
                        <Textarea
                          dir={draft.fields.type === 'json' ? 'ltr' : 'auto'}
                          aria-invalid={Boolean(valueError)}
                          value={draft.fields.value}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              fields: {
                                ...draft.fields,
                                value: event.target.value,
                              },
                            })
                          }
                        />
                      ) : (
                        <Input
                          type="text"
                          inputMode="decimal"
                          dir="ltr"
                          aria-invalid={Boolean(valueError)}
                          value={draft.fields.value}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              fields: {
                                ...draft.fields,
                                value: event.target.value,
                              },
                            })
                          }
                        />
                      )}
                    </label>
                  </>
                )}
                {valueError && (
                  <p role="alert" className="text-sm text-destructive">
                    {t(valueErrorLabels[valueError])}
                  </p>
                )}
                <label className="grid gap-1 text-sm">
                  {t('Who receives this setting?')}
                  <select
                    className={selectClass}
                    value={draft.fields.audience}
                    onChange={(event) => {
                      const audience = event.target.value as Audience
                      setDraft({
                        ...draft,
                        fields: { ...draft.fields, audience, audienceIds: [] },
                      })
                    }}
                  >
                    {(Object.keys(audiences) as Audience[]).map((audience) => (
                      <option key={audience} value={audience}>
                        {t(audiences[audience])}
                      </option>
                    ))}
                  </select>
                </label>
                {draft.fields.audience === 'users' && (
                  <AudienceUsers
                    projectId={projectId}
                    userIds={draft.fields.audienceIds}
                    onChange={(audienceIds) =>
                      setDraft({
                        ...draft,
                        fields: { ...draft.fields, audienceIds },
                      })
                    }
                  />
                )}
                {draft.fields.audience === 'teams' && (
                  <label className="grid gap-1 text-sm">
                    {t('Team IDs')}
                    <Textarea
                      key={draft.fields.audience}
                      dir="ltr"
                      required
                      defaultValue={draft.fields.audienceIds.join('\n')}
                      aria-invalid={Boolean(invalidAudience)}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          fields: {
                            ...draft.fields,
                            audienceIds: [
                              ...new Set(
                                event.target.value
                                  .split(/[\s,]+/)
                                  .filter(Boolean),
                              ),
                            ],
                          },
                        })
                      }
                    />
                    <span className="text-muted-foreground">
                      {t(
                        'Enter up to 50 IDs, separated by commas or new lines.',
                      )}
                    </span>
                  </label>
                )}
                {draft.existing && (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={draft.fields.enabled}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          fields: {
                            ...draft.fields,
                            enabled: event.target.checked,
                          },
                        })
                      }
                    />
                    {t('Publish to selected audience')}
                  </label>
                )}
              </fieldset>
              {(save.error || draftStale) && (
                <p role="alert" className="text-sm text-destructive">
                  {draftStale || saveConflict
                    ? staleMessage
                    : getErrorMessage(save.error)}
                </p>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={save.isPending}
                  onClick={() => setDraft(undefined)}
                >
                  {t('Cancel')}
                </Button>
                <Button
                  type="submit"
                  disabled={
                    !validConfigKey(draft.fields.key) ||
                    Boolean(invalidAudience) ||
                    Boolean(valueError) ||
                    Boolean(bannerInvalid) ||
                    draftStale ||
                    save.isPending ||
                    saveConflict
                  }
                >
                  {t('Save')}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
      <AlertDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleting(undefined)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Delete config entry')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('Remove {key} from Remote config.').replace(
                '{key}',
                deleting?.key ?? '',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {(remove.error || deletionStale) && (
            <p role="alert" className="text-sm text-destructive">
              {deletionStale || isConflict(remove.error)
                ? staleMessage
                : getErrorMessage(remove.error)}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              {t('Cancel')}
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={
                !deleting ||
                deletionStale ||
                remove.isPending ||
                isConflict(remove.error)
              }
              onClick={() => {
                if (deleting && !deletionStale) remove.mutate(deleting)
              }}
            >
              {t('Delete config entry')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
