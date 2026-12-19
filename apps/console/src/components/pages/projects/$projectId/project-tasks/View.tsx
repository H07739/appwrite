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
import { Input } from '@/components/ui/input'
import { sdk } from '@/lib/appwrite/sdk'
import { useI18n } from '@/lib/i18n'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import {
  deadlineMatches,
  downloadDeadlines,
  type DeadlineFilter,
} from './deadlines'

import {
  TaskEditor,
  emptyFields,
  isConflict,
  priorities,
  priorityList,
  selectClass,
  statusList,
  statuses,
  useTaskSave,
  type Draft,
  type Priority,
  type Status,
  type Task,
  type TaskFields,
  type TaskList,
} from './TaskEditor'

function localToday() {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-')
}

function fieldsFromTask(task: Task): TaskFields {
  const { title, description, status, priority, dueDate } = task
  return { title, description, status, priority, dueDate }
}

export function View({ projectId }: { projectId: string }) {
  const t = useT()
  const { language } = useI18n()
  const client = sdk.forProject(projectId).project.client
  const base = client.config.endpoint + '/project-tasks'
  const queryKey = ['project', projectId, 'tasks']
  const cache = useQueryClient()
  const [search, setSearch] = useState('')
  const [deadline, setDeadline] = useState<DeadlineFilter>('all')
  const [priority, setPriority] = useState<Priority | ''>('')
  const [status, setStatus] = useState<Status | ''>('')
  const [draft, setDraft] = useState<Draft>()
  const [deleting, setDeleting] = useState<Task>()
  const list = useQuery<TaskList>({
    queryKey,
    queryFn: () => client.call('get', new URL(base)),
  })

  function refreshOnConflict(error: unknown) {
    if (isConflict(error)) return cache.invalidateQueries({ queryKey })
  }

  function mutationError(error: unknown) {
    return isConflict(error)
      ? t('This task changed. Reopen it to use the latest version.')
      : getErrorMessage(error)
  }

  const move = useTaskSave(projectId)
  const remove = useMutation({
    mutationFn: (task: Task) => {
      const url = new URL(base + '/' + encodeURIComponent(task.id))
      return client.call(
        'delete',
        url,
        { 'content-type': 'application/json' },
        { revision: task.revision },
      )
    },
    onSuccess: async (_, task) => {
      await cache.cancelQueries({ queryKey })
      cache.setQueryData<TaskList>(
        queryKey,
        (data) =>
          data && {
            tasks: data.tasks.filter((item) => item.id !== task.id),
          },
      )
      await cache.refetchQueries({ queryKey })
      setDeleting(undefined)
    },
    onError: refreshOnConflict,
  })
  const searchTerm = search.trim().toLocaleLowerCase()
  const tasks = list.data?.tasks ?? []
  const draftStale = !!(
    draft?.existing &&
    list.data &&
    tasks.find((task) => task.id === draft.existing?.id)?.revision !==
      draft.existing.revision
  )
  const deletionStale = !!(
    deleting &&
    list.data &&
    tasks.find((task) => task.id === deleting.id)?.revision !==
      deleting.revision
  )
  const today = localToday()
  const visibleTasks = tasks.filter(
    (task) =>
      deadlineMatches(task, deadline, today) &&
      (!priority || task.priority === priority) &&
      (!status || task.status === status) &&
      (task.title.toLocaleLowerCase().includes(searchTerm) ||
        task.description.toLocaleLowerCase().includes(searchTerm)),
  )
  const scheduled = visibleTasks.filter(
    (task) => task.dueDate && task.status !== 'done',
  )
  const dateFormat = new Intl.DateTimeFormat(language, {
    dateStyle: 'medium',
    timeZone: 'UTC',
  })
  const busy = move.isPending || remove.isPending

  function openEditor(task?: Task) {
    setDraft({
      fields: task ? fieldsFromTask(task) : { ...emptyFields },
      existing: task,
    })
  }

  return (
    <section
      className="mx-auto grid w-full max-w-7xl gap-4 p-4 sm:p-6"
      aria-label={t('Project tasks')}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{t('Project tasks')}</h1>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={list.isFetching || busy}
            onClick={() => void list.refetch()}
          >
            {t('Refresh')}
          </Button>
          <Button
            type="button"
            disabled={busy || !list.data}
            onClick={() => openEditor()}
          >
            {t('Add task')}
          </Button>
        </div>
      </header>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,auto)_minmax(8rem,auto)]">
        <label className="grid min-w-0 gap-1 text-sm">
          {t('Search project tasks')}
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          {t('Status')}
          <select
            className={selectClass}
            value={status}
            onChange={(event) => setStatus(event.target.value as Status | '')}
          >
            <option value="">{t('All task statuses')}</option>
            {statusList.map((value) => (
              <option key={value} value={value}>
                {t(statuses[value])}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          {t('Priority')}
          <select
            className={selectClass}
            value={priority}
            onChange={(event) =>
              setPriority(event.target.value as Priority | '')
            }
          >
            <option value="">{t('All task priorities')}</option>
            {priorityList.map((value) => (
              <option key={value} value={value}>
                {t(priorities[value])}
              </option>
            ))}
          </select>
        </label>
      </div>
      {list.data && tasks.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid min-w-0 gap-1 text-sm">
            {t('Deadlines')}
            <select
              className={selectClass}
              value={deadline}
              onChange={(e) => setDeadline(e.target.value as DeadlineFilter)}
            >
              <option value="all">{t('All deadlines')}</option>
              <option value="late">{t('Past due')}</option>
              <option value="today">{t('Due today')}</option>
              <option value="week">{t('Due in the next 7 days')}</option>
              <option value="undated">{t('No due date')}</option>
            </select>
          </label>
          <Button
            variant="outline"
            type="button"
            disabled={scheduled.length === 0}
            onClick={() => downloadDeadlines(scheduled)}
          >
            {t('Download calendar')} (.ics)
          </Button>
          <p className="basis-full text-xs text-muted-foreground">
            {t(
              'Exports titles and dates for matching unfinished tasks with a deadline.',
            )}
          </p>
        </div>
      )}
      {list.isPending && <p role="status">{t('Loading project tasks…')}</p>}
      {list.error && (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(list.error)}
        </p>
      )}
      {move.error != null && (
        <p role="alert" className="text-sm text-destructive">
          {mutationError(move.error)}
        </p>
      )}
      {list.data && (
        <div className="grid min-w-0 gap-4 lg:grid-cols-3">
          {(status ? [status] : statusList).map((column) => {
            const items = visibleTasks.filter((task) => task.status === column)
            return (
              <section
                key={column}
                aria-label={t(statuses[column])}
                className="min-w-0 space-y-3 rounded-xl border border-border bg-muted/30 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-medium">{t(statuses[column])}</h2>
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {items.length}
                  </span>
                </div>
                {!items.length && (
                  <p className="text-sm text-muted-foreground">
                    {t('No tasks in this column.')}
                  </p>
                )}
                {items.length > 0 && (
                  <ul className="grid gap-3">
                    {items.map((task) => {
                      const date = task.dueDate
                        ? new Date(task.dueDate + 'T00:00:00Z')
                        : undefined
                      const overdue =
                        task.status !== 'done' && !!date && task.dueDate < today
                      return (
                        <li
                          key={task.id}
                          className="min-w-0 space-y-2 rounded-lg border border-border bg-background p-3"
                        >
                          <h3
                            id={'project-task-' + task.id}
                            className="break-words font-medium"
                            dir="auto"
                          >
                            {task.title}
                          </h3>
                          {task.description && (
                            <p
                              className="whitespace-pre-wrap break-words text-sm text-muted-foreground"
                              dir="auto"
                            >
                              {task.description}
                            </p>
                          )}
                          {(task.createdBy || task.updatedBy) && (
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                              {task.createdBy && (
                                <span>
                                  {t('Created by')} <bdi>{task.createdBy}</bdi>
                                </span>
                              )}
                              {task.updatedBy && (
                                <span>
                                  {t('Last edited by')}{' '}
                                  <bdi>{task.updatedBy}</bdi>
                                </span>
                              )}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              variant={
                                task.priority === 'high' ? 'warning' : 'outline'
                              }
                            >
                              {t(priorities[task.priority])}
                            </Badge>
                            {date && (
                              <span className="text-sm text-muted-foreground">
                                {t('Due date')}{' '}
                                <time dateTime={task.dueDate}>
                                  {dateFormat.format(date)}
                                </time>
                              </span>
                            )}
                            {overdue && (
                              <Badge variant="error">{t('Past due')}</Badge>
                            )}
                          </div>
                          <div className="flex flex-wrap items-end gap-2">
                            <label className="grid min-w-28 flex-1 gap-1 text-sm">
                              {t('Status')}
                              <select
                                className={selectClass}
                                aria-label={t(
                                  'Change status for {title}',
                                ).replace('{title}', task.title)}
                                value={task.status}
                                disabled={busy}
                                onChange={(event) =>
                                  move.mutate({
                                    existing: task,
                                    fields: {
                                      ...fieldsFromTask(task),
                                      status: event.target.value as Status,
                                    },
                                  })
                                }
                              >
                                {statusList.map((value) => (
                                  <option key={value} value={value}>
                                    {t(statuses[value])}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              aria-describedby={'project-task-' + task.id}
                              disabled={busy}
                              onClick={() => openEditor(task)}
                            >
                              {t('Edit')}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              aria-describedby={'project-task-' + task.id}
                              disabled={busy}
                              onClick={() =>
                                setDraft({
                                  fields: {
                                    ...emptyFields,
                                    title: task.title,
                                    description: task.description,
                                    priority: task.priority,
                                  },
                                })
                              }
                            >
                              {t('Duplicate task')}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              aria-describedby={'project-task-' + task.id}
                              disabled={busy}
                              onClick={() => {
                                remove.reset()
                                setDeleting(task)
                              }}
                            >
                              {t('Delete')}
                            </Button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
            )
          })}
        </div>
      )}
      <TaskEditor
        projectId={projectId}
        draft={draft}
        setDraft={setDraft}
        draftStale={draftStale}
      />
      <AlertDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleting(undefined)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Delete task')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('Remove {title} from the task board.').replace(
                '{title}',
                deleting?.title ?? '',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {(remove.error || deletionStale) && (
            <p role="alert" className="text-sm text-destructive">
              {deletionStale
                ? t('This task changed. Reopen it to use the latest version.')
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
                remove.isPending ||
                isConflict(remove.error) ||
                deletionStale
              }
              onClick={() => {
                if (deleting && !deletionStale) remove.mutate(deleting)
              }}
            >
              {t('Delete task')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
