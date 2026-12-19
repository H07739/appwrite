import { useMutation, useQueryClient } from '@tanstack/react-query'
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

export const statuses = {
  todo: 'Not started',
  doing: 'In progress',
  done: 'Done',
} as const
export const priorities = {
  low: 'Low priority',
  normal: 'Normal priority',
  high: 'High priority',
} as const

export type Status = keyof typeof statuses
export type Priority = keyof typeof priorities
export type TaskFields = {
  title: string
  description: string
  status: Status
  priority: Priority
  dueDate: string
}
export type Task = TaskFields & {
  id: string
  revision: number
  createdBy: string
  updatedBy: string
  createdAt: string
  updatedAt: string
}
export type Draft = { fields: TaskFields; existing?: Task }
export type TaskList = { tasks: Task[] }

export const statusList: Status[] = ['todo', 'doing', 'done']
export const priorityList: Priority[] = ['low', 'normal', 'high']
export const emptyFields: TaskFields = {
  title: '',
  description: '',
  status: 'todo',
  priority: 'normal',
  dueDate: '',
}
export const selectClass =
  'min-h-9 w-full rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-ring'

export function isConflict(error: unknown) {
  return error instanceof Error && 'code' in error && error.code === 409
}

export function useTaskSave(projectId: string, onSaved?: () => void) {
  const client = sdk.forProject(projectId).project.client
  const base = client.config.endpoint + '/project-tasks'
  const queryKey = ['project', projectId, 'tasks']
  const cache = useQueryClient()

  async function saveTask({ fields, existing }: Draft): Promise<Task> {
    const headers = { 'content-type': 'application/json' }
    return existing
      ? client.call(
          'put',
          new URL(base + '/' + encodeURIComponent(existing.id)),
          headers,
          { ...fields, revision: existing.revision },
        )
      : client.call('post', new URL(base), headers, fields)
  }

  async function updateTaskList(task: Task) {
    await cache.cancelQueries({ queryKey })
    cache.setQueryData<TaskList>(queryKey, (data) => {
      if (!data) return data
      const found = data.tasks.some((item) => item.id === task.id)
      return {
        tasks: found
          ? data.tasks.map((item) =>
              item.id === task.id && task.revision >= item.revision
                ? task
                : item,
            )
          : [...data.tasks, task],
      }
    })
    await cache.invalidateQueries({ queryKey })
  }

  return useMutation({
    mutationFn: saveTask,
    onSuccess: async (task) => {
      await updateTaskList(task)
      onSaved?.()
    },
    onError: (error) => {
      if (isConflict(error)) return cache.invalidateQueries({ queryKey })
    },
  })
}

type EditorProps = {
  projectId: string
  draft?: Draft
  setDraft: (draft?: Draft) => void
  draftStale?: boolean
  description?: string
  onSaved?: () => void
}

export function TaskEditor(props: EditorProps) {
  return props.draft ? <OpenEditor {...props} draft={props.draft} /> : null
}

function OpenEditor({
  projectId,
  draft,
  setDraft,
  draftStale,
  description,
  onSaved,
}: EditorProps & { draft: Draft }) {
  const t = useT()
  const save = useTaskSave(projectId, () => {
    onSaved?.()
    setDraft(undefined)
  })

  function mutationError(error: unknown) {
    return isConflict(error)
      ? t('This task changed. Reopen it to use the latest version.')
      : getErrorMessage(error)
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) setDraft(undefined)
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {draft.existing ? t('Edit task') : t('Add task')}
          </DialogTitle>
          <DialogDescription>
            {description ??
              t('Set a title, status, priority, and optional due date.')}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (
              draft.fields.title.trim() &&
              !save.isPending &&
              !isConflict(save.error) &&
              !draftStale
            ) {
              save.mutate({
                ...draft,
                fields: {
                  ...draft.fields,
                  title: draft.fields.title.trim(),
                },
              })
            }
          }}
        >
          <fieldset className="grid gap-3" disabled={save.isPending}>
            <label className="grid gap-1 text-sm">
              {t('Task title')}
              <Input
                required
                maxLength={128}
                value={draft.fields.title}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    fields: { ...draft.fields, title: event.target.value },
                  })
                }
              />
            </label>
            <label className="grid gap-1 text-sm">
              {t('Description')}
              <Textarea
                maxLength={2000}
                value={draft.fields.description}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    fields: {
                      ...draft.fields,
                      description: event.target.value,
                    },
                  })
                }
              />
            </label>
            <label className="grid gap-1 text-sm">
              {t('Status')}
              <select
                className={selectClass}
                value={draft.fields.status}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    fields: {
                      ...draft.fields,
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
            <label className="grid gap-1 text-sm">
              {t('Priority')}
              <select
                className={selectClass}
                value={draft.fields.priority}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    fields: {
                      ...draft.fields,
                      priority: event.target.value as Priority,
                    },
                  })
                }
              >
                {priorityList.map((value) => (
                  <option key={value} value={value}>
                    {t(priorities[value])}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              {t('Due date')}
              <Input
                type="date"
                value={draft.fields.dueDate}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    fields: {
                      ...draft.fields,
                      dueDate: event.target.value,
                    },
                  })
                }
              />
            </label>
          </fieldset>
          {(save.error || draftStale) && (
            <p role="alert" className="text-sm text-destructive">
              {draftStale
                ? t('This task changed. Reopen it to use the latest version.')
                : mutationError(save.error)}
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
                !draft.fields.title.trim() ||
                save.isPending ||
                isConflict(save.error) ||
                draftStale
              }
            >
              {t('Save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
