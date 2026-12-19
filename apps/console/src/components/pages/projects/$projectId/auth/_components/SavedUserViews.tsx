import { useState } from 'react'
import { Bookmark } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useT } from '@/lib/i18n/translate'
import {
  buildFilterQueryString,
  encodeSort,
  getOperatorsForColumn,
  mapToQueryParam,
  MIN_SEARCH_LENGTH,
  parseSort,
  usersFilterColumns,
  type CompactFilterKey,
} from '@/lib/table-filters'

type UserViewCriteria = { search?: string; query?: string; sort?: string }
type UserView = { id: string; name: string; criteria: UserViewCriteria }

const columns = new Map(usersFilterColumns.map((column) => [column.id, column]))

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function userViewStorageKey(accountId: string, projectId: string) {
  return 'console.auth.userViews.v1:' + JSON.stringify([accountId, projectId])
}

function parseUserFilter(value: unknown): CompactFilterKey | null {
  if (
    !isRecord(value) ||
    typeof value.c !== 'string' ||
    typeof value.o !== 'string'
  )
    return null
  const column = columns.get(value.c)
  if (!column) return null
  const operator = getOperatorsForColumn(column).find(
    ({ key }) => key === value.o,
  )
  if (!operator) return null

  const key = { c: column.id, o: operator.key }
  const input = value.v
  if (operator.noValue) return key
  if (column.id === 'status')
    return typeof input === 'boolean' ? { ...key, v: input } : null
  if (typeof input !== 'string' || !input.trim()) return null
  if (column.type === 'datetime') {
    const parts = input.split(',')
    const range = operator.key === 'between' || operator.key === 'notBetween'
    if (
      parts.length !== (range ? 2 : 1) ||
      parts.some((part) => !Number.isFinite(Date.parse(part)))
    )
      return null
  }
  return { ...key, v: input }
}

export function parseUserViewCriteria(value: unknown): UserViewCriteria | null {
  if (!isRecord(value)) return null
  const criteria: UserViewCriteria = {}
  if (value.search !== undefined) {
    if (typeof value.search !== 'string') return null
    const search = value.search.trim()
    if (search.length > 256 || (search && search.length < MIN_SEARCH_LENGTH))
      return null
    if (search) criteria.search = search
  }
  if (value.sort !== undefined && value.sort !== '') {
    if (typeof value.sort !== 'string') return null
    const sort = parseSort(value.sort)
    if (!sort || !columns.has(sort.sortBy)) return null
    criteria.sort = encodeSort(sort.sortBy, sort.sortOrder)
  }
  if (value.query !== undefined && value.query !== '') {
    if (typeof value.query !== 'string') return null
    try {
      const rows: unknown = JSON.parse(decodeURIComponent(value.query))
      if (!Array.isArray(rows) || rows.length > 100) return null
      const filters = new Map<CompactFilterKey, string>()
      for (const row of rows) {
        const filter = parseUserFilter(row)
        if (!filter) return null
        const query = buildFilterQueryString(filter.o, filter.c, filter.v)
        if (query.length > 4096) return null
        filters.set(filter, query)
      }
      if (filters.size) criteria.query = mapToQueryParam(filters)
    } catch {
      return null
    }
  }
  return criteria
}

export function readSavedUserViews(raw: string | null): UserView[] {
  if (!raw) return []
  try {
    const payload: unknown = JSON.parse(raw)
    if (!Array.isArray(payload)) return []
    const views: UserView[] = []
    const ids = new Set<string>()
    const names = new Set<string>()
    for (const row of payload) {
      if (
        !isRecord(row) ||
        typeof row.id !== 'string' ||
        typeof row.name !== 'string'
      )
        continue
      const { id } = row
      const name = row.name.trim()
      if (
        !/^[a-z0-9-]{1,36}$/i.test(id) ||
        !name ||
        name.length > 80 ||
        ids.has(id) ||
        names.has(name.toLowerCase())
      )
        continue
      const criteria = parseUserViewCriteria(row.criteria)
      if (!criteria) continue
      ids.add(id)
      names.add(name.toLowerCase())
      views.push({ id, name, criteria })
    }
    return views
  } catch {
    return []
  }
}

export function SavedUserViews({
  storageKey,
  criteria,
  onApply,
}: {
  storageKey: string
  criteria: UserViewCriteria
  onApply: (criteria: UserViewCriteria) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [views, setViews] = useState<UserView[]>([])
  const [draft, setDraft] = useState<{ name: string; id?: string }>()
  const [deleting, setDeleting] = useState<string>()
  const [error, setError] = useState('')
  const [unavailable, setUnavailable] = useState(false)

  function changeOpen(next: boolean) {
    setOpen(next)
    setDraft(undefined)
    setDeleting(undefined)
    setError('')
    if (!next) return
    try {
      setViews(readSavedUserViews(localStorage.getItem(storageKey)))
      setUnavailable(false)
    } catch {
      setViews([])
      setUnavailable(true)
      setError(t('Browser storage is unavailable.'))
    }
  }

  function changeViews(update: (current: UserView[]) => UserView[] | null) {
    try {
      const current = readSavedUserViews(localStorage.getItem(storageKey))
      const next = update(current)
      if (!next) return
      localStorage.setItem(storageKey, JSON.stringify(next))
      setViews(next)
      setDraft(undefined)
      setDeleting(undefined)
      setError('')
    } catch {
      setError(t('Could not save user views in this browser.'))
    }
  }

  function saveDraft() {
    const name = draft?.name.trim()
    if (!name || name.length > 80) return
    changeViews((current) => {
      if (
        current.some(
          (view) =>
            view.id !== draft?.id &&
            view.name.toLowerCase() === name.toLowerCase(),
        )
      ) {
        setError(t('A user view already uses this name.'))
        return null
      }
      if (draft?.id)
        return current.map((view) =>
          view.id === draft.id ? { ...view, name } : view,
        )
      const validated = parseUserViewCriteria(criteria)
      if (!validated) {
        setError(
          t('Remove unsupported search criteria before saving this view.'),
        )
        return null
      }
      return [
        ...current,
        { id: crypto.randomUUID(), name, criteria: validated },
      ]
    })
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline">
          <Bookmark className="size-4" aria-hidden />
          {t('Saved user views')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('Saved user views')}</DialogTitle>
          <DialogDescription>
            {t(
              'Save search terms, filters, and sorting for this account and project in this browser.',
            )}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {draft ? (
          <form
            className="grid min-w-0 gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              saveDraft()
            }}
          >
            <label className="grid min-w-0 gap-2 text-sm">
              {t('User view name')}
              <Input
                autoFocus
                dir="auto"
                maxLength={80}
                required
                value={draft.name}
                onInput={(event) =>
                  setDraft({ ...draft, name: event.currentTarget.value })
                }
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={!draft.name.trim()}>
                {t('Save')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDraft(undefined)
                  setError('')
                }}
              >
                {t('Cancel')}
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div>
              <Button
                type="button"
                size="sm"
                disabled={unavailable}
                onClick={() => {
                  setDraft({ name: '' })
                  setDeleting(undefined)
                  setError('')
                }}
              >
                {t('Save current user view')}
              </Button>
            </div>
            {views.length === 0 && !unavailable && (
              <p className="text-sm text-muted-foreground">
                {t('No user views saved yet.')}
              </p>
            )}
            {views.length > 0 && (
              <ul className="min-w-0 space-y-2">
                {views.map((view) => (
                  <li
                    key={view.id}
                    className="min-w-0 rounded-md border border-border p-3"
                  >
                    <bdi className="block break-all text-sm font-medium">
                      {view.name}
                    </bdi>
                    {deleting === view.id ? (
                      <div className="mt-2 space-y-2">
                        <p className="text-sm">
                          {t('Delete this saved user view?')}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            onClick={() =>
                              changeViews((current) =>
                                current.filter(({ id }) => id !== view.id),
                              )
                            }
                          >
                            {t('Delete')}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setDeleting(undefined)}
                          >
                            {t('Cancel')}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          aria-label={t('Apply user view {name}').replace(
                            '{name}',
                            view.name,
                          )}
                          onClick={() => {
                            onApply(view.criteria)
                            changeOpen(false)
                          }}
                        >
                          {t('Apply')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={t('Rename user view {name}').replace(
                            '{name}',
                            view.name,
                          )}
                          onClick={() => {
                            setDraft({ id: view.id, name: view.name })
                            setError('')
                          }}
                        >
                          {t('Rename')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={t('Delete user view {name}').replace(
                            '{name}',
                            view.name,
                          )}
                          onClick={() => setDeleting(view.id)}
                        >
                          {t('Delete')}
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
