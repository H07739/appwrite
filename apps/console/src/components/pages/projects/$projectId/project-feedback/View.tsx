import {
  TaskEditor,
  emptyFields,
  type Draft,
} from '../project-tasks/TaskEditor'
import { FeedbackEmbed } from './FeedbackEmbed'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Star } from 'lucide-react'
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
import { sdk } from '@/lib/appwrite/sdk'
import { useI18n } from '@/lib/i18n'
import { useT } from '@/lib/i18n/translate'
import { cn } from '@/lib/utils'
import { getErrorMessage } from '@/lib/utils/error-formatting'

const statuses = {
  new: 'New feedback',
  reviewing: 'Under review',
  resolved: 'Review complete',
} as const
const statusList = ['new', 'reviewing', 'resolved'] as const
const ratingList = [1, 2, 3, 4, 5] as const

type Status = keyof typeof statuses
type FeedbackSettings = { enabled: boolean; revision: number }
type Feedback = {
  id: string
  rating: number
  comment: string
  status: Status
  createdAt: string
  updatedAt: string
  revision: number
}
type Inbox = FeedbackSettings & {
  items: Feedback[]
  more: boolean
}

const selectClass =
  'min-h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-ring'

function isConflict(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 409
}

function Rating({ rating, label }: { rating: number; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      className="inline-flex gap-0.5"
      dir="ltr"
    >
      {ratingList.map((star) => (
        <Star
          key={star}
          size={16}
          className={cn(
            'text-muted-foreground',
            star <= Math.round(rating) && 'fill-amber-500 text-amber-600',
          )}
          aria-hidden
        />
      ))}
    </span>
  )
}

export function View({ projectId }: { projectId: string }) {
  const t = useT()
  const { language } = useI18n()
  const client = sdk.forProject(projectId).project.client
  const base = client.config.endpoint + '/project-feedback'
  const cache = useQueryClient()
  const queryRoot = ['project', projectId, 'feedback']
  const [cursors, setCursors] = useState<string[]>([''])
  const cursor = cursors.at(-1) ?? ''
  const queryKey = [...queryRoot, cursor]
  const [search, setSearch] = useState('')
  const [rating, setRating] = useState('')
  const [status, setStatus] = useState<Status | ''>('')
  const [draft, setDraft] = useState<Draft>()
  const [taskCreated, setTaskCreated] = useState(false)
  const [deleting, setDeleting] = useState<Feedback>()
  const list = useQuery<Inbox>({
    queryKey,
    queryFn: () => {
      const url = new URL(base)
      if (cursor) url.searchParams.set('cursor', cursor)
      return client.call('get', url)
    },
  })

  const headers = { 'content-type': 'application/json' }
  function feedbackUrl(id: string) {
    return new URL(base + '/' + encodeURIComponent(id))
  }

  function refreshOnConflict(error: unknown) {
    if (isConflict(error))
      return cache.invalidateQueries({ queryKey: queryRoot })
  }

  function mutationError(error: unknown) {
    return isConflict(error)
      ? t('Feedback changed. Review the latest version and try again.')
      : getErrorMessage(error)
  }

  const saveSettings = useMutation({
    mutationFn: (settings: FeedbackSettings): Promise<FeedbackSettings> =>
      client.call('put', new URL(base + '/settings'), headers, settings),
    onSuccess: async (settings) => {
      await cache.cancelQueries({ queryKey: queryRoot })
      cache.setQueriesData<Inbox>(
        { queryKey: queryRoot },
        (data) => data && { ...data, ...settings },
      )
      await cache.invalidateQueries({ queryKey: queryRoot })
    },
    onError: refreshOnConflict,
  })

  const saveStatus = useMutation({
    mutationFn: ({
      item,
      status,
    }: {
      item: Feedback
      status: Status
    }): Promise<Feedback> =>
      client.call('put', feedbackUrl(item.id), headers, {
        status,
        revision: item.revision,
      }),
    onSuccess: async (updated) => {
      await cache.cancelQueries({ queryKey: queryRoot })
      cache.setQueriesData<Inbox>(
        { queryKey: queryRoot },
        (data) =>
          data && {
            ...data,
            items: data.items.map((item) =>
              item.id === updated.id ? updated : item,
            ),
          },
      )
      await cache.invalidateQueries({ queryKey: queryRoot })
    },
    onError: refreshOnConflict,
  })

  const remove = useMutation({
    mutationFn: (item: Feedback) =>
      client.call('delete', feedbackUrl(item.id), headers, {
        revision: item.revision,
      }),
    onSuccess: async (_, item) => {
      await cache.cancelQueries({ queryKey: queryRoot })
      cache.setQueriesData<Inbox>(
        { queryKey: queryRoot },
        (data) =>
          data && {
            ...data,
            items: data.items.filter((entry) => entry.id !== item.id),
          },
      )
      setDeleting(undefined)
      await cache.invalidateQueries({ queryKey: queryRoot })
    },
    onError: refreshOnConflict,
  })

  const busy =
    saveSettings.isPending || saveStatus.isPending || remove.isPending
  const searchTerm = search.trim().toLocaleLowerCase()
  const items = list.data?.items ?? []
  const visibleItems = items.filter(
    (item) =>
      (!rating || item.rating === Number(rating)) &&
      (!status || item.status === status) &&
      item.comment.toLocaleLowerCase().includes(searchTerm),
  )
  const average = items.length
    ? items.reduce((total, item) => total + item.rating, 0) / items.length
    : null
  const unresolved = items.filter((item) => item.status !== 'resolved').length
  const count = new Intl.NumberFormat(language)
  const score = new Intl.NumberFormat(language, { maximumFractionDigits: 1 })
  const date = new Intl.DateTimeFormat(language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const lastId = items.at(-1)?.id
  const deletionStale = !!(
    deleting &&
    list.data &&
    items.find(({ id }) => id === deleting.id)?.revision !== deleting.revision
  )

  function ratingLabel(value: number) {
    return t('{rating} out of 5 stars').replace('{rating}', score.format(value))
  }

  return (
    <section
      className="mx-auto grid w-full max-w-7xl gap-4 p-4 sm:p-6"
      aria-label={t('Feedback inbox')}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{t('Feedback inbox')}</h1>
        <Button
          type="button"
          variant="outline"
          disabled={list.isFetching || busy}
          onClick={() => void list.refetch()}
        >
          {t('Refresh')}
        </Button>
      </header>
      <FeedbackEmbed projectId={projectId} />
      <TaskEditor
        projectId={projectId}
        draft={draft}
        setDraft={setDraft}
        onSaved={() => setTaskCreated(true)}
        description={t(
          'Review the comment and remove private details. The task stays on the board even if you delete the feedback.',
        )}
      />
      {taskCreated && (
        <p className="text-sm text-muted-foreground" role="status">
          {t('Task saved to Project tasks. Feedback status is unchanged.')}
        </p>
      )}

      {list.isPending && <p role="status">{t('Loading feedback…')}</p>}
      {list.error && (
        <p className="text-sm text-destructive" role="alert">
          {getErrorMessage(list.error)}
        </p>
      )}
      {list.data && (
        <>
          <section
            className="space-y-3 rounded-lg border border-border p-4"
            aria-label={t('Feedback collection')}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-medium">{t('Feedback collection')}</h2>
                  <Badge variant={list.data.enabled ? 'active' : 'inactive'}>
                    {list.data.enabled ? t('Enabled') : t('Disabled')}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {t(
                    'When enabled, signed-in users can submit a star rating and a comment.',
                  )}
                </p>
              </div>
              <Button
                type="button"
                variant={list.data.enabled ? 'outline' : 'default'}
                disabled={busy || list.isFetching}
                onClick={() => {
                  if (list.data)
                    saveSettings.mutate({
                      enabled: !list.data.enabled,
                      revision: list.data.revision,
                    })
                }}
              >
                {list.data.enabled
                  ? t('Disable feedback')
                  : t('Enable feedback')}
              </Button>
            </div>
            {saveSettings.error != null && (
              <p role="alert" className="text-sm text-destructive">
                {mutationError(saveSettings.error)}
              </p>
            )}
          </section>
          <section aria-label={t('Feedback summary')}>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border px-4 py-3">
                <dt className="text-sm text-muted-foreground">
                  {t('Feedback on this page')}
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  {count.format(items.length)}
                </dd>
              </div>
              <div className="rounded-lg border border-border px-4 py-3">
                <dt className="text-sm text-muted-foreground">
                  {t('Average rating')}
                </dt>
                <dd className="mt-1 flex items-center gap-2 text-lg font-semibold tabular-nums">
                  {average === null ? (
                    '—'
                  ) : (
                    <>
                      <span aria-hidden>{score.format(average)}</span>
                      <Rating rating={average} label={ratingLabel(average)} />
                    </>
                  )}
                </dd>
              </div>
              <div className="rounded-lg border border-border px-4 py-3">
                <dt className="text-sm text-muted-foreground">
                  {t('Open feedback')}
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">
                  {count.format(unresolved)}
                </dd>
              </div>
            </dl>
          </section>

          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,auto)_minmax(8rem,auto)]">
            <label className="grid gap-1 text-sm">
              {t('Search comments on this page')}
              <Input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm">
              {t('Rating')}
              <select
                className={selectClass}
                value={rating}
                onChange={(event) => setRating(event.target.value)}
              >
                <option value="">{t('All ratings')}</option>
                {ratingList.map((value) => (
                  <option key={value} value={value}>
                    {ratingLabel(value)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              {t('Status')}
              <select
                className={selectClass}
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as Status | '')
                }
              >
                <option value="">{t('All feedback statuses')}</option>
                {statusList.map((value) => (
                  <option key={value} value={value}>
                    {t(statuses[value])}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="text-sm text-muted-foreground">
            {t('Counts and filters apply to this page.')}
          </p>

          {saveStatus.error && (
            <p role="alert" className="text-sm text-destructive">
              {mutationError(saveStatus.error)}
            </p>
          )}
          {!visibleItems.length ? (
            <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">
              {items.length
                ? t('No feedback matches these filters.')
                : t('No feedback on this page.')}
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {visibleItems.map((item) => (
                <li
                  key={item.id}
                  className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto]"
                >
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Rating
                        rating={item.rating}
                        label={ratingLabel(item.rating)}
                      />
                      <time
                        className="text-xs text-muted-foreground"
                        dateTime={item.createdAt}
                      >
                        {date.format(new Date(item.createdAt))}
                      </time>
                    </div>
                    <p
                      className="whitespace-pre-wrap break-words text-sm"
                      dir="auto"
                    >
                      {item.comment || t('No comment')}
                    </p>
                  </div>
                  <div className="flex max-w-sm flex-wrap items-end gap-2">
                    <label className="grid min-w-32 flex-1 gap-1 text-sm">
                      {t('Status')}
                      <select
                        aria-label={t(
                          'Change status for feedback {id}',
                        ).replace('{id}', item.id)}
                        className={selectClass}
                        disabled={busy || list.isFetching}
                        value={item.status}
                        onChange={(event) => {
                          saveStatus.reset()
                          saveStatus.mutate({
                            item,
                            status: event.target.value as Status,
                          })
                        }}
                      >
                        {statusList.map((value) => (
                          <option key={value} value={value}>
                            {t(statuses[value])}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      disabled={busy || list.isFetching}
                      onClick={() => {
                        setTaskCreated(false)
                        setDraft({
                          fields: {
                            ...emptyFields,
                            title: t('Review feedback ({rating}/5)').replace(
                              '{rating}',
                              String(item.rating),
                            ),
                            description: item.comment,
                          },
                        })
                      }}
                    >
                      {t('Create task')}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      disabled={busy || list.isFetching}
                      aria-label={t('Delete feedback {id}').replace(
                        '{id}',
                        item.id,
                      )}
                      onClick={() => {
                        remove.reset()
                        setDeleting(item)
                      }}
                    >
                      {t('Delete')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {(list.data || cursors.length > 1) && (
        <nav
          className="flex flex-wrap items-center justify-between gap-2"
          aria-label={t('Feedback pages')}
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={cursors.length < 2 || busy || list.isFetching}
            onClick={() => setCursors((current) => current.slice(0, -1))}
          >
            {t('Previous page')}
          </Button>
          <span className="text-sm text-muted-foreground" role="status">
            {t('Page {page}').replace('{page}', count.format(cursors.length))}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!list.data?.more || !lastId || busy || list.isFetching}
            onClick={() => {
              if (lastId) setCursors((current) => [...current, lastId])
            }}
          >
            {t('Next page')}
          </Button>
        </nav>
      )}

      <AlertDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleting(undefined)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Delete feedback')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('Remove this rating and comment from the feedback inbox.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {(remove.error || deletionStale) && (
            <p role="alert" className="text-sm text-destructive">
              {deletionStale
                ? t(
                    'Feedback changed. Review the latest version and try again.',
                  )
                : mutationError(remove.error)}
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
              {t('Delete feedback')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
