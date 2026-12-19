import { useState, type FormEvent } from 'react'
import { MessageCircle, UsersRound, X } from 'lucide-react'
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
import { useT } from '@/lib/i18n/translate'
import { cn } from '@/lib/utils'
import { ChatIconButton } from './ChatPresentation'
import type { Person } from './api'

export type NewConversation = {
  type: 'direct' | 'group'
  title: string
  memberIds: string[]
}

export function CreateConversation({
  onClose,
  onCreate,
  pending,
  error,
  ownId,
  contacts,
  direction,
  maxMembers,
  maxTitleLength,
}: {
  onClose: () => void
  onCreate: (draft: NewConversation) => void
  pending: boolean
  error?: string
  ownId: string
  contacts: Person[]
  direction: 'ltr' | 'rtl'
  maxMembers: number
  maxTitleLength: number
}) {
  const t = useT()
  const [type, setType] = useState<NewConversation['type']>('direct')
  const [title, setTitle] = useState('')
  const [ids, setIds] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const memberIds = [
    ...new Set([...selected, ...ids.split(/[\s,،]+/u).filter(Boolean)]),
  ]
  const selectable = contacts.filter((contact) => contact.id !== ownId)
  const includesSelf = memberIds.includes(ownId)
  const group = type === 'group'
  const wrongCount = group
    ? memberIds.length < 1 || memberIds.length > maxMembers
    : memberIds.length !== 1
  const valid =
    !wrongCount &&
    !includesSelf &&
    (!group ||
      (!!title.trim() && Array.from(title.trim()).length <= maxTitleLength))

  function selectContact(id: string) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((selectedId) => selectedId !== id)
        : group
          ? [...current, id]
          : [id],
    )
    if (!group) setIds('')
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!valid || pending) return
    onCreate({ type, title: group ? title.trim() : '', memberIds })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent
        dir={direction}
        showCloseButton={false}
        className="max-h-[min(680px,calc(100dvh-2rem))] overflow-y-auto rounded-2xl p-5 sm:p-6"
      >
        <DialogHeader className="pe-9 text-start">
          <DialogTitle>{t('New conversation')}</DialogTitle>
          <DialogDescription>
            {selectable.length
              ? t('Choose members or enter their exact project user IDs.')
              : t('Add project users by their exact user IDs.')}
          </DialogDescription>
        </DialogHeader>
        <ChatIconButton
          label={t('Close')}
          className="absolute end-3 top-3"
          onClick={onClose}
          disabled={pending}
        >
          <X aria-hidden />
        </ChatIconButton>
        <form className="space-y-4" onSubmit={submit}>
          <fieldset disabled={pending} className="space-y-4">
            <legend className="sr-only">{t('Conversation type')}</legend>
            <div className="grid grid-cols-2 gap-2">
              {(['direct', 'group'] as const).map((value) => {
                const Icon = value === 'direct' ? MessageCircle : UsersRound
                return (
                  <label
                    key={value}
                    className={cn(
                      'flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors hover:bg-muted focus-within:ring-2 focus-within:ring-ring',
                      type === value &&
                        'border-foreground/40 bg-muted text-foreground',
                    )}
                  >
                    <input
                      type="radio"
                      name="conversation-type"
                      value={value}
                      className="sr-only"
                      checked={type === value}
                      onChange={() => {
                        setType(value)
                        setSelected([])
                        setIds('')
                      }}
                    />
                    <Icon aria-hidden className="size-4 shrink-0" />
                    {value === 'direct' ? t('Direct message') : t('Group chat')}
                  </label>
                )
              })}
            </div>
            {group && (
              <label className="block space-y-1.5 text-sm font-medium">
                <span>{t('Group name')}</span>
                <Input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={maxTitleLength * 2}
                  dir="auto"
                  required
                />
              </label>
            )}
            {selectable.length > 0 && (
              <fieldset className="space-y-1.5">
                <legend className="mb-1.5 text-sm font-medium">
                  {t('Choose members')}
                </legend>
                <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border p-1.5">
                  {selectable.map((person) => (
                    <label
                      key={person.id}
                      className="flex min-h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-muted"
                    >
                      <input
                        type={group ? 'checkbox' : 'radio'}
                        name="selected-chat-contact"
                        checked={selected.includes(person.id)}
                        onChange={() => selectContact(person.id)}
                        className="accent-primary"
                      />
                      <bdi className="min-w-0 truncate">
                        {person.name || person.id}
                      </bdi>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <label className="block space-y-1.5 text-sm font-medium">
              <span>{group ? t('Member IDs') : t('Recipient user ID')}</span>
              <Input
                dir="ltr"
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                value={ids}
                onChange={(event) => {
                  setIds(event.target.value)
                  if (!group) setSelected([])
                }}
                aria-invalid={includesSelf || undefined}
                required={selected.length === 0}
              />
              {group && (
                <span className="block text-xs font-normal text-muted-foreground">
                  {t('Separate user IDs with commas or spaces.')}
                </span>
              )}
            </label>
            {group && Array.from(title.trim()).length > maxTitleLength && (
              <p className="text-sm text-destructive" role="alert">
                {t('Group names can contain up to 80 characters.')}
              </p>
            )}
            {includesSelf && (
              <p className="text-sm text-destructive" role="alert">
                {t('Enter other user IDs. You are already included.')}
              </p>
            )}
            {group && memberIds.length > maxMembers && (
              <p className="text-sm text-destructive" role="alert">
                {t('This exceeds the group member limit.')}
              </p>
            )}
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={pending}
            >
              {t('Cancel')}
            </Button>
            <Button
              type="submit"
              variant="brandCta"
              disabled={!valid || pending}
            >
              {group ? t('Create group chat') : t('Open direct message')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
