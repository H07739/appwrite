import { useState } from 'react'
import { MessagesSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/lib/i18n/translate'
import { appendReply, readReplies, type ReplyTemplate } from './quick-replies'

export function QuickReplies({
  projectId,
  identity,
  agent,
  customer,
  text,
  disabled,
  onInsert,
}: {
  projectId: string
  identity: string
  agent: string
  customer: string
  text: string
  disabled: boolean
  onInsert: (text: string) => void
}) {
  const t = useT()
  const key = JSON.stringify(['support-replies', projectId, identity])
  const [open, setOpen] = useState(false)
  const [replies, setReplies] = useState<ReplyTemplate[]>([])
  const [filter, setFilter] = useState('')
  const [draft, setDraft] = useState<ReplyTemplate & { index?: number }>()
  const [deleting, setDeleting] = useState<number>()
  const [error, setError] = useState('')
  const [readOnly, setReadOnly] = useState(false)

  function changeOpen(next: boolean) {
    setOpen(next)
    setError('')
    setDraft(undefined)
    setDeleting(undefined)
    setFilter('')
    if (!next) return
    try {
      setReplies(readReplies(localStorage.getItem(key)))
      setReadOnly(false)
    } catch {
      setReplies([])
      setReadOnly(true)
      setError(t('Browser storage is unavailable.'))
    }
  }

  function persist(next: ReplyTemplate[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next))
      setReplies(next)
      setDraft(undefined)
      setDeleting(undefined)
      setFilter('')
      setError('')
    } catch {
      setError(t('Could not save replies in this browser.'))
    }
  }

  function insert(body: string) {
    if (disabled) return
    const message = appendReply(text, body, customer, agent)
    if (message === null) {
      setError(t('This reply would exceed 4,000 characters.'))
      return
    }
    onInsert(message)
    changeOpen(false)
  }

  const visible = replies
    .map((reply, index) => ({ ...reply, index }))
    .filter(({ title, text }) =>
      (title + ' ' + text).toLowerCase().includes(filter.trim().toLowerCase()),
    )

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled}>
          <MessagesSquare aria-hidden className="size-4" />
          {t('Quick replies')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('Quick replies')}</DialogTitle>
          <DialogDescription>
            {t(
              'Saved for this agent and project in this browser. Insert a reply, review it, then press Send.',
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
              event.stopPropagation()
              if (!draft.title.trim() || !draft.text.trim()) return
              const item = {
                title: draft.title.trim(),
                text: draft.text.trim(),
              }
              persist(
                draft.index === undefined
                  ? [...replies, item]
                  : replies.map((old, i) => (i === draft.index ? item : old)),
              )
            }}
          >
            <label className="grid gap-2 text-sm">
              {t('Reply title')}
              <Input
                required
                maxLength={80}
                dir="auto"
                value={draft.title}
                onInput={(e) =>
                  setDraft({ ...draft, title: e.currentTarget.value })
                }
              />
            </label>
            <label className="grid gap-2 text-sm">
              {t('Reply text')}
              <Textarea
                required
                rows={5}
                maxLength={4000}
                dir="auto"
                value={draft.text}
                onInput={(e) =>
                  setDraft({ ...draft, text: e.currentTarget.value })
                }
              />
            </label>
            <p className="text-xs text-muted-foreground">
              {t(
                'Use {{customer}} for the customer name and {{agent}} for your name. Avoid private information.',
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                disabled={!draft.title.trim() || !draft.text.trim()}
              >
                {t('Save reply')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDraft(undefined)}
              >
                {t('Cancel')}
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="search"
                className="min-w-0 flex-1 basis-40"
                placeholder={t('Search replies')}
                aria-label={t('Search replies')}
                value={filter}
                onInput={(e) => {
                  setFilter(e.currentTarget.value)
                  setDeleting(undefined)
                }}
              />
              <Button
                type="button"
                disabled={readOnly}
                onClick={() => {
                  setDeleting(undefined)
                  setDraft({ title: '', text: '' })
                }}
              >
                {t('New reply')}
              </Button>
            </div>
            {!visible.length && (
              <p role="status" className="text-sm text-muted-foreground">
                {t('No saved replies to show.')}
              </p>
            )}
            {visible.map(({ title, text: body, index }) => (
              <article
                key={index}
                className="grid min-w-0 gap-2 rounded-lg border p-3 text-sm"
              >
                <strong dir="auto" className="break-words">
                  {title}
                </strong>
                <p
                  dir="auto"
                  className="whitespace-pre-wrap [overflow-wrap:anywhere]"
                >
                  {body}
                </p>
                {deleting === index ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() =>
                        persist(replies.filter((_, i) => i !== index))
                      }
                    >
                      {t('Confirm reply deletion')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDeleting(undefined)}
                    >
                      {t('Cancel')}
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={disabled}
                      onClick={() => insert(body)}
                    >
                      {t('Insert reply')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setDeleting(undefined)
                        setDraft({ title, text: body, index })
                      }}
                    >
                      {t('Edit')}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleting(index)}
                    >
                      {t('Delete')}
                    </Button>
                  </div>
                )}
              </article>
            ))}
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
