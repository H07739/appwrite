import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Archive,
  ArchiveRestore,
  Ban,
  LogOut,
  Search,
  Smile,
  ArrowLeft,
  Bell,
  BellOff,
  ChevronDown,
  Ellipsis,
  Pencil,
  Pin,
  PinOff,
  Send,
  Star,
  StarOff,
  Copy,
  X,
} from 'lucide-react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useT } from '@/lib/i18n/translate'
import {
  chatErrorCode,
  ChatAvatar,
  ChatEmpty,
  ChatIconButton,
  ChatTime,
} from './ChatPresentation'
import { ChatMessage } from './ChatMessage'
import type { ChatApi, Message, Person, Room } from './api'

const MAX_MESSAGE_LENGTH = 4000
const roomPollMs = 4000
const typingIntervalMs = 2500
const typingIdleMs = 1700

type StatusAction =
  | 'pin'
  | 'mute'
  | 'archive'
  | 'leave'
  | 'block'
  | 'star'
  | 'unstar'
type MessageAction =
  | { action: 'edit' | 'delete' | 'react'; message: Message; value: string }
  | { action: 'send'; value: string; replyTo: string; clientId: string }
type Draft = { text: string; replyTo: string }
export const emptyDraft: Draft = { text: '', replyTo: '' }

function subscribeVisibility(callback: () => void) {
  document.addEventListener('visibilitychange', callback)
  return () => document.removeEventListener('visibilitychange', callback)
}

const isVisible = () => document.visibilityState === 'visible'
const serverVisibility = () => false

export function roomTitle(
  room: Room,
  self: string,
  groupFallback: string,
  directFallback: string,
) {
  if (room.kind === 'group') return room.title || groupFallback
  const other = room.members.find((person) => person.id !== self)
  return other?.name || other?.id || directFallback
}

function mergeMessages(previous: Message[], incoming: Message[]) {
  const items = new Map(previous.map((message) => [message.id, message]))
  for (const message of incoming) {
    const current = items.get(message.id)
    if (
      !current ||
      message.revision > current.revision ||
      (message.revision === current.revision &&
        message.updatedAt >= current.updatedAt)
    ) {
      items.set(message.id, message)
    }
  }
  return [...items.values()].sort((left, right) => {
    return left.createdAt.localeCompare(right.createdAt)
  })
}

export function Thread({
  api,
  me,
  scope,
  initialRoom,
  draft,
  onDraft,
  onBack,
  onLeave,
  onRoom,
  onCopy,
  direction,
  language,
  timeZone,
}: {
  api: ChatApi
  me: Person
  scope: string
  initialRoom: Room
  draft: Draft
  onDraft: (draft: Draft, expected?: Draft) => void
  onBack: () => void
  onLeave: () => void
  onRoom: (room: Room) => void
  onCopy: (text: string) => void
  direction: 'ltr' | 'rtl'
  language: string
  timeZone: string
}) {
  const t = useT()
  const cache = useQueryClient()
  const visible = useSyncExternalStore(
    subscribeVisibility,
    isVisible,
    serverVisibility,
  )
  const id = initialRoom.id
  const queryKey = useMemo(
    () => ['chat-messenger', scope, 'messages', id],
    [scope, id],
  )
  const latest = useQuery({
    queryKey,
    queryFn: () => api.messages(id),
    gcTime: 0,
    refetchInterval: roomPollMs,
    refetchOnWindowFocus: 'always',
    staleTime: 1000,
    retry: false,
  })
  const accessLost =
    latest.isError &&
    [401, 403, 404].some((code) => code === chatErrorCode(latest.error))
  const room = latest.data?.room ?? initialRoom
  const title = roomTitle(room, me.id, t('Group chat'), t('Direct message'))
  const [retained, setRetained] = useState<Message[]>([])
  const [olderMore, setOlderMore] = useState<boolean>()
  const [olderBusy, setOlderBusy] = useState(false)
  const [olderError, setOlderError] = useState(false)
  const [bottom, setBottom] = useState(true)
  const [showStars, setShowStars] = useState(false)
  const stars = useQuery({
    queryKey: [...queryKey, 'starred'],
    queryFn: () => api.messages(id, undefined, 'starred'),
    enabled: showStars && !accessLost,
    gcTime: 0,
    refetchInterval: roomPollMs,
    retry: false,
  })
  const [leaving, setLeaving] = useState(false)
  const [search, setSearch] = useState<string>()
  const [emoji, setEmoji] = useState(false)
  const [editing, setEditing] = useState<Message>()
  const [editText, setEditText] = useState('')
  const [deleting, setDeleting] = useState<Message>()
  const scroll = useRef<HTMLDivElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const heightBeforePrepend = useRef<{ top: number; height: number }>(null)
  const olderRequest = useRef(false)
  const messageRequest = useRef(false)
  const readPending = useRef(false)
  const lastRead = useRef('')
  const sendAttempt = useRef<{
    text: string
    replyTo: string
    clientId: string
  }>(null)
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const typingFlight = useRef<Promise<unknown>>(Promise.resolve())
  const lastTyping = useRef(0)
  const startedTyping = useRef(false)
  const latestMessages = latest.data?.messages
  const messages = useMemo(
    () => mergeMessages(retained, latestMessages ?? []),
    [latestMessages, retained],
  )
  const needle = search
    ?.trim()
    .normalize('NFKD')
    .replace(/\p{M}|ـ/gu, '')
    .toLocaleLowerCase()
  const shown = needle
    ? messages.filter(
        (message) =>
          !message.deleted &&
          message.text
            .normalize('NFKD')
            .replace(/\p{M}|ـ/gu, '')
            .toLocaleLowerCase()
            .includes(needle),
      )
    : messages
  const newest = latestMessages?.at(-1)
  const linkedMessages = useMemo(
    () => new Map(messages.map((message) => [message.id, message])),
    [messages],
  )
  const oldest = messages[0]
  const more = olderMore ?? latest.data?.more ?? false
  const authors = new Map(
    room.members.map((person) => [person.id, person.name || person.id]),
  )
  const author = (senderId: string) =>
    senderId === me.id
      ? t('You')
      : (authors.get(senderId) ?? t('Conversation member'))
  const peopleTyping = room.typing.filter((personId) => personId !== me.id)
  const text = editing ? editText : draft.text
  const reply = linkedMessages.get(draft.replyTo)
  const formatDay = useMemo(
    () => new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }),
    [timeZone],
  )

  useEffect(() => {
    if (latestMessages)
      setRetained((items) => mergeMessages(items, latestMessages))
  }, [latestMessages])

  useEffect(() => {
    if (back.current?.getClientRects().length)
      back.current.focus({ preventScroll: true })
  }, [])

  function sendTyping(value: '1' | '0') {
    typingFlight.current = typingFlight.current
      .catch(() => undefined)
      .then(() => api.update(id, 'typing', value))
      .catch(() => undefined)
  }

  function stopTyping() {
    if (typingTimer.current) clearTimeout(typingTimer.current)
    typingTimer.current = null
    if (!startedTyping.current) return
    startedTyping.current = false
    lastTyping.current = 0
    sendTyping('0')
  }

  useEffect(() => {
    return () => {
      if (typingTimer.current) clearTimeout(typingTimer.current)
      if (startedTyping.current) {
        void typingFlight.current
          .then(() => api.update(id, 'typing', '0'))
          .catch(() => undefined)
      }
    }
  }, [api, id])

  useEffect(() => {
    if (
      showStars ||
      needle ||
      !visible ||
      !bottom ||
      accessLost ||
      !newest ||
      !room.unread
    )
      return
    if (readPending.current || lastRead.current === newest.id) return
    readPending.current = true
    lastRead.current = newest.id
    void api.update(id, 'read', newest.id).then(
      (updated) => {
        readPending.current = false
        cache.setQueryData<Awaited<ReturnType<ChatApi['messages']>>>(
          queryKey,
          (data) => (data ? { ...data, room: updated } : data),
        )
        onRoom(updated)
      },
      () => {
        readPending.current = false
        lastRead.current = ''
      },
    )
  }, [
    accessLost,
    api,
    bottom,
    cache,
    id,
    latest.dataUpdatedAt,
    needle,
    newest,
    onRoom,
    room.unread,
    showStars,
    queryKey,
    visible,
  ])

  useLayoutEffect(() => {
    const panel = scroll.current
    if (!panel) return
    const before = heightBeforePrepend.current
    if (before) {
      panel.scrollTop = before.top + (panel.scrollHeight - before.height)
      heightBeforePrepend.current = null
    } else if (bottom) {
      panel.scrollTop = panel.scrollHeight
    }
  }, [messages, bottom])

  const mutation = useMutation({
    mutationFn: (operation: MessageAction) =>
      operation.action === 'send'
        ? api.send(id, operation.value, operation.replyTo, operation.clientId)
        : api.change(
            id,
            operation.message.id,
            operation.action,
            operation.value,
            operation.message.revision,
          ),
    onSuccess: (message, operation) => {
      setRetained((items) => mergeMessages(items, [message]))
      void latest.refetch()
      if (operation.action === 'send') {
        sendAttempt.current = null
        onDraft(emptyDraft, {
          text: operation.value,
          replyTo: operation.replyTo,
        })
        setBottom(true)
      }
      if (operation.action === 'edit') {
        setEditing(undefined)
        setEditText('')
      }
      if (operation.action === 'delete') setDeleting(undefined)
    },
    onError: (error, operation) => {
      if (chatErrorCode(error) === 409) {
        if (operation.action === 'delete') setDeleting(undefined)
        if (operation.action === 'edit') {
          setEditing(undefined)
          setEditText('')
        }
        void latest.refetch()
      }
    },
    onSettled: () => {
      messageRequest.current = false
    },
  })

  const preference = useMutation({
    mutationFn: ({ action, value }: { action: StatusAction; value: string }) =>
      api.update(id, action, value),
    onSuccess: (updated, { action, value }) => {
      if (action === 'leave') {
        onLeave()
        return
      }
      if (action === 'star' || action === 'unstar') {
        void cache.invalidateQueries({ queryKey: [...queryKey, 'starred'] })
      }
      if (!updated.canSend) {
        stopTyping()
        setEditing(undefined)
        setEmoji(false)
      }
      cache.setQueryData<Awaited<ReturnType<ChatApi['messages']>>>(
        queryKey,
        (data) => (data ? { ...data, room: updated } : data),
      )
      onRoom(updated)
      if (action === 'archive' && value === '1') onBack()
    },
  })

  function setText(value: string) {
    if (editing) {
      setEditText(value)
      return
    }
    onDraft({ text: value, replyTo: draft.replyTo })
    if (!value.trim() || !visible) {
      stopTyping()
      return
    }
    const now = Date.now()
    if (now - lastTyping.current >= typingIntervalMs) {
      startedTyping.current = true
      lastTyping.current = now
      sendTyping('1')
    }
    if (typingTimer.current) clearTimeout(typingTimer.current)
    typingTimer.current = setTimeout(stopTyping, typingIdleMs)
  }

  function run(operation: MessageAction) {
    if (messageRequest.current) return
    messageRequest.current = true
    mutation.mutate(operation)
  }

  function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault()
    const value = text.trim()
    if (
      !value ||
      Array.from(value).length > MAX_MESSAGE_LENGTH ||
      messageRequest.current ||
      accessLost ||
      !room.canSend ||
      latest.isPending
    )
      return
    if (editing) {
      if (value !== editing.text)
        run({ action: 'edit', message: editing, value })
      return
    }
    stopTyping()
    const previous = sendAttempt.current
    const clientId =
      previous?.text === value && previous.replyTo === draft.replyTo
        ? previous.clientId
        : Array.from(
            globalThis.crypto.getRandomValues(new Uint8Array(16)),
            (byte) => byte.toString(16).padStart(2, '0'),
          ).join('')
    sendAttempt.current = { text: value, replyTo: draft.replyTo, clientId }
    run({ action: 'send', value, replyTo: draft.replyTo, clientId })
  }

  function handleKeys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape' && !mutation.isPending) {
      if (editing) setEditing(undefined)
      else if (draft.replyTo) onDraft({ ...draft, replyTo: '' })
    }
    if (
      event.key !== 'Enter' ||
      event.shiftKey ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    )
      return
    event.preventDefault()
    submit()
  }

  async function loadOlder() {
    if (!oldest || olderRequest.current) return
    olderRequest.current = true
    setOlderBusy(true)
    setOlderError(false)
    try {
      const result = await api.messages(id, oldest.id)
      const panel = scroll.current
      if (panel)
        heightBeforePrepend.current = {
          top: panel.scrollTop,
          height: panel.scrollHeight,
        }
      setRetained((items) => mergeMessages(result.messages, items))
      setOlderMore(result.more)
    } catch {
      setOlderError(true)
    } finally {
      olderRequest.current = false
      setOlderBusy(false)
    }
  }

  function beginEdit(message: Message) {
    stopTyping()
    setEditing(message)
    setEditText(message.text)
    textarea.current?.focus()
  }

  function beginReply(message: Message) {
    setEditing(undefined)
    onDraft({ ...draft, replyTo: message.id })
    textarea.current?.focus()
  }

  const conversationSubtitle =
    room.kind === 'group' ? t('Group chat') : t('Direct message')
  const mutationError = mutation.isError
    ? chatErrorCode(mutation.error) === 409
      ? t('This message changed. Review the latest version and try again.')
      : mutation.variables?.action === 'send'
        ? t('Message could not be sent. Try again.')
        : t('Message could not be updated. Try again.')
    : null
  const draftLength = Array.from(text.trim()).length
  const statusError = preference.isError
    ? t('Conversation preferences could not be updated.')
    : null

  return (
    <section
      aria-label={t('Conversation')}
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-background"
    >
      <header className="flex h-[68px] shrink-0 items-center gap-2 border-b border-border/80 px-3 sm:px-5">
        <ChatIconButton
          ref={back}
          label={t('Back to conversations')}
          onClick={onBack}
          className="@3xl/chat:hidden"
        >
          <ArrowLeft aria-hidden className="rtl:rotate-180" />
        </ChatIconButton>
        {!accessLost && (
          <ChatAvatar
            size="medium"
            title={title}
            group={room.kind === 'group'}
          />
        )}
        <div className="min-w-0 flex-1 px-1">
          <h3
            dir="auto"
            className="truncate text-start text-[15px] font-semibold"
          >
            {accessLost ? t('Conversation unavailable') : title}
          </h3>
          {!accessLost && (
            <p className="truncate text-xs text-muted-foreground">
              {conversationSubtitle}
            </p>
          )}
        </div>
        {!accessLost && (
          <ChatIconButton
            label={t('Search messages')}
            onClick={() => setSearch(search === undefined ? '' : undefined)}
          >
            <Search aria-hidden />
          </ChatIconButton>
        )}
        {!accessLost && (
          <DropdownMenu dir={direction}>
            <DropdownMenuTrigger asChild>
              <ChatIconButton label={t('Conversation settings')}>
                <Ellipsis aria-hidden className="size-5!" />
              </ChatIconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setShowStars(true)}>
                <Star aria-hidden />
                {t('Starred messages')}
                <span className="ms-auto text-xs text-muted-foreground">
                  {room.starredIds?.length ?? 0}
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={preference.isPending}
                onSelect={() =>
                  preference.mutate({
                    action: 'pin',
                    value: room.pinned ? '0' : '1',
                  })
                }
              >
                {room.pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />}
                {room.pinned ? t('Unpin conversation') : t('Pin conversation')}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={preference.isPending}
                onSelect={() =>
                  preference.mutate({
                    action: 'mute',
                    value: room.muted ? '0' : '1',
                  })
                }
              >
                {room.muted ? <Bell aria-hidden /> : <BellOff aria-hidden />}
                {room.muted ? t('Unmute conversation') : t('Mute conversation')}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={preference.isPending}
                onSelect={() =>
                  preference.mutate({
                    action: 'archive',
                    value: room.archived ? '0' : '1',
                  })
                }
              >
                {room.archived ? (
                  <ArchiveRestore aria-hidden />
                ) : (
                  <Archive aria-hidden />
                )}
                {room.archived
                  ? t('Restore conversation')
                  : t('Archive conversation')}
              </DropdownMenuItem>
              {room.kind === 'direct' ? (
                <DropdownMenuItem
                  disabled={preference.isPending}
                  onSelect={() =>
                    preference.mutate({
                      action: 'block',
                      value: room.blockedByMe ? '0' : '1',
                    })
                  }
                >
                  <Ban aria-hidden />
                  {room.blockedByMe
                    ? t('Unblock private messages')
                    : t('Block private messages')}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  variant="destructive"
                  disabled={preference.isPending}
                  onSelect={() => setLeaving(true)}
                >
                  <LogOut aria-hidden />
                  {t('Leave group')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>
      {!accessLost && search !== undefined && (
        <div className="flex items-center gap-2 border-b p-2">
          <input
            type="search"
            className="h-9 min-w-0 flex-1 rounded-lg border bg-background px-2 text-sm"
            value={search}
            aria-label={t('Search loaded messages')}
            placeholder={t('Search loaded messages')}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setSearch(undefined)
            }}
          />
          <span role="status" className="text-sm tabular-nums">
            {new Intl.NumberFormat(language).format(shown.length)}
          </span>
          <ChatIconButton
            label={t('Close')}
            onClick={() => setSearch(undefined)}
          >
            <X aria-hidden />
          </ChatIconButton>
        </div>
      )}
      {accessLost ? (
        <ChatEmpty
          title={t('Conversation unavailable')}
          description={t('You no longer have access to this conversation.')}
          action={
            <Button type="button" variant="outline" onClick={onBack}>
              {t('Back to conversations')}
            </Button>
          }
        />
      ) : (
        <>
          {latest.isError && (
            <div
              className="flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2 text-xs text-destructive"
              role="alert"
            >
              {t('Could not refresh messages.')}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void latest.refetch()}
              >
                {t('Retry')}
              </Button>
            </div>
          )}
          <div className="relative flex min-h-0 flex-1 flex-col bg-muted/30">
            <div
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-5 sm:px-6 [overflow-anchor:none]"
              ref={scroll}
              onScroll={(event) => {
                const node = event.currentTarget
                setBottom(
                  node.scrollHeight - node.scrollTop - node.clientHeight < 90,
                )
              }}
            >
              {latest.isPending ? (
                <div
                  className="grid h-full place-items-center text-sm text-muted-foreground"
                  role="status"
                >
                  {t('Loading messages...')}
                </div>
              ) : messages.length === 0 && !latest.isError ? (
                <ChatEmpty
                  title={t('Start the conversation')}
                  description={t('Send the first message below.')}
                />
              ) : (
                <div className="mx-auto w-full max-w-3xl">
                  {more && (
                    <div className="pt-3 text-center">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={olderBusy}
                        onClick={() => void loadOlder()}
                      >
                        {t('Load earlier messages')}
                      </Button>
                      {olderError && (
                        <p
                          role="alert"
                          className="mt-1 text-sm text-destructive"
                        >
                          {t('Could not load earlier messages.')}
                        </p>
                      )}
                    </div>
                  )}
                  <ol aria-label={t('Message history')} className="pb-1">
                    {shown.map((message, index) => {
                      const previous = shown[index - 1]
                      const day = formatDay.format(new Date(message.createdAt))
                      const newDay =
                        !previous ||
                        formatDay.format(new Date(previous.createdAt)) !== day
                      const linked = linkedMessages.get(message.replyTo)
                      const ownLatest =
                        message.senderId === me.id &&
                        message.id === newest?.id &&
                        !message.deleted
                      return (
                        <ChatMessageEntry
                          key={message.id}
                          dateSeparator={newDay ? message.createdAt : undefined}
                          language={language}
                          timeZone={timeZone}
                        >
                          <ChatMessage
                            message={message}
                            sender={author(message.senderId)}
                            reply={
                              linked
                                ? {
                                    sender: author(linked.senderId),
                                    text: linked.deleted
                                      ? t('Message deleted')
                                      : linked.text,
                                  }
                                : undefined
                            }
                            myId={me.id}
                            grouped={
                              !newDay && previous?.senderId === message.senderId
                            }
                            group={room.kind === 'group'}
                            readReceipt={
                              ownLatest
                                ? room.readBy.some(
                                    (personId) => personId !== me.id,
                                  )
                                  ? 'read'
                                  : 'sent'
                                : undefined
                            }
                            direction={direction}
                            language={language}
                            timeZone={timeZone}
                            canSend={room.canSend}
                            pending={mutation.isPending || preference.isPending}
                            starred={
                              room.starredIds?.includes(message.id) ?? false
                            }
                            onStar={() => {
                              const starred = room.starredIds?.includes(
                                message.id,
                              )
                              if (!starred && room.starredIds?.length >= 20) {
                                setShowStars(true)
                                return
                              }
                              preference.mutate({
                                action: starred ? 'unstar' : 'star',
                                value: message.id,
                              })
                            }}
                            react={(value) =>
                              run({ action: 'react', message, value })
                            }
                            onReply={() => beginReply(message)}
                            onCopy={() => onCopy(message.text)}
                            onEdit={() => beginEdit(message)}
                            onDelete={() => setDeleting(message)}
                          />
                        </ChatMessageEntry>
                      )
                    })}
                  </ol>
                </div>
              )}
            </div>
            {!bottom && messages.length > 0 && (
              <ChatIconButton
                label={t('Jump to latest message')}
                onClick={() => {
                  setBottom(true)
                  textarea.current?.focus({ preventScroll: true })
                }}
                className="absolute bottom-2 end-4 z-10 border bg-background shadow-sm"
              >
                <ChevronDown aria-hidden />
              </ChatIconButton>
            )}
          </div>
          <div className="shrink-0 border-t border-border/80 px-3 pb-3 pt-1.5 sm:px-5">
            {peopleTyping.length > 0 && (
              <p
                className="mb-1 px-1 text-xs text-muted-foreground"
                role="status"
              >
                <span className="font-medium">{t('Typing:')}</span>{' '}
                <bdi>
                  {new Intl.ListFormat(language).format(
                    peopleTyping.map(author),
                  )}
                </bdi>
              </p>
            )}
            {(statusError || mutationError) && (
              <p className="mb-1 px-1 text-sm text-destructive" role="alert">
                {mutationError ?? statusError}
              </p>
            )}
            {!room.canSend ? (
              <p
                role="status"
                className="py-2 text-center text-sm text-muted-foreground"
              >
                {room.blockedByMe
                  ? t('You blocked private messages here.')
                  : t('Sending is unavailable in this chat.')}
              </p>
            ) : (
              <>
                {(editing || draft.replyTo) && (
                  <div className="mb-1 flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/55 px-3 py-1">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">
                        {editing
                          ? t('Updating message')
                          : t('Replying to message')}
                      </p>
                      <p
                        dir="auto"
                        className="truncate text-xs text-muted-foreground"
                      >
                        {editing?.text ??
                          (reply?.deleted
                            ? t('Message deleted')
                            : reply?.text) ??
                          t('Earlier message')}
                      </p>
                    </div>
                    <ChatIconButton
                      label={t('Cancel')}
                      className="size-8"
                      disabled={mutation.isPending}
                      onClick={() => {
                        if (editing) setEditing(undefined)
                        else onDraft({ ...draft, replyTo: '' })
                        textarea.current?.focus()
                      }}
                    >
                      <X aria-hidden />
                    </ChatIconButton>
                  </div>
                )}
                {emoji && (
                  <div
                    className="mb-2 grid grid-cols-8 gap-1"
                    aria-label={t('Emoji')}
                  >
                    {[
                      '🙂',
                      '😂',
                      '❤️',
                      '👍',
                      '🎉',
                      '😢',
                      '😍',
                      '🤝',
                      '🤔',
                      '👏',
                      '🔥',
                      '🙏',
                      '👋',
                      '😮',
                      '🥹',
                      '✨',
                    ].map((icon) => (
                      <button
                        key={icon}
                        type="button"
                        className="rounded-lg p-1 text-xl hover:bg-muted"
                        onClick={() => {
                          const start =
                            textarea.current?.selectionStart ?? text.length
                          const end =
                            textarea.current?.selectionEnd ?? text.length
                          const value =
                            text.slice(0, start) + icon + text.slice(end)
                          if (Array.from(value).length > MAX_MESSAGE_LENGTH)
                            return
                          setText(value)
                          requestAnimationFrame(() => {
                            textarea.current?.focus()
                            textarea.current?.setSelectionRange(
                              start + icon.length,
                              start + icon.length,
                            )
                          })
                        }}
                      >
                        {icon}
                      </button>
                    ))}
                  </div>
                )}
                <form
                  className="flex items-end gap-2 rounded-2xl border border-border bg-muted/45 p-1.5 focus-within:border-ring"
                  onSubmit={submit}
                >
                  <ChatIconButton
                    label={t('Emoji')}
                    disabled={mutation.isPending}
                    onClick={() => setEmoji(!emoji)}
                  >
                    <Smile aria-hidden />
                  </ChatIconButton>
                  <textarea
                    ref={textarea}
                    value={text}
                    rows={1}
                    dir="auto"
                    placeholder={t('Write a message...')}
                    aria-label={
                      editing ? t('Update message') : t('Write a message')
                    }
                    maxLength={MAX_MESSAGE_LENGTH * 2}
                    onInput={(event) => setText(event.currentTarget.value)}
                    onKeyDown={handleKeys}
                    readOnly={
                      mutation.isPending &&
                      (mutation.variables?.action === 'send' ||
                        mutation.variables?.action === 'edit')
                    }
                    className="min-h-[38px] max-h-24 min-w-0 flex-1 resize-y bg-transparent px-2 py-2 text-start text-base leading-5 outline-none placeholder:text-muted-foreground sm:text-sm"
                  />
                  <Button
                    type="submit"
                    variant="brandCta"
                    size="icon"
                    className="size-[38px] rounded-xl"
                    aria-label={editing ? t('Save message') : t('Send message')}
                    title={editing ? t('Save message') : t('Send message')}
                    disabled={
                      !draftLength ||
                      draftLength > MAX_MESSAGE_LENGTH ||
                      !!(editing && text.trim() === editing.text) ||
                      mutation.isPending ||
                      latest.isPending
                    }
                  >
                    {editing ? (
                      <Pencil aria-hidden />
                    ) : (
                      <Send aria-hidden className="rtl:-scale-x-100" />
                    )}
                  </Button>
                </form>
                {draftLength > MAX_MESSAGE_LENGTH ? (
                  <p
                    className="mt-1 px-1 text-xs text-destructive"
                    role="alert"
                  >
                    {t('Messages can contain up to 4,000 characters.')}
                  </p>
                ) : (
                  <p className="mt-1 hidden px-1 text-[11px] text-muted-foreground sm:block">
                    {t('Enter to send, Shift+Enter for a new line')}
                  </p>
                )}
              </>
            )}
          </div>
        </>
      )}
      <Dialog open={showStars && !accessLost} onOpenChange={setShowStars}>
        <DialogContent
          dir={direction}
          className="max-h-[85dvh] overflow-y-auto"
        >
          <DialogHeader className="text-start">
            <DialogTitle className="flex items-center gap-2">
              <Star
                aria-hidden
                className="size-5 fill-amber-400 text-amber-600"
              />
              {t('Starred messages')}
            </DialogTitle>
            <DialogDescription>
              {t(
                'Star up to 20 messages in this conversation. Only you can see your stars.',
              )}
            </DialogDescription>
          </DialogHeader>
          {room.starredIds?.length >= 20 && (
            <p role="status" className="text-sm">
              {t('Remove a star to save another message.')}
            </p>
          )}
          {statusError && (
            <p role="alert" className="text-sm text-destructive">
              {statusError}
            </p>
          )}
          {stars.isError ? (
            <p role="alert">{t('Could not refresh messages.')}</p>
          ) : stars.isPending ? (
            <p>{t('Loading messages...')}</p>
          ) : !stars.data.messages.length ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {t('No starred messages yet')}
            </p>
          ) : (
            <ul className="min-w-0 divide-y divide-border">
              {stars.data.messages.map((message) => (
                <li key={message.id} className="py-3">
                  <div className="flex items-center gap-1">
                    <bdi className="min-w-0 flex-1 truncate text-sm font-semibold">
                      {author(message.senderId)}
                    </bdi>
                    <ChatTime
                      language={language}
                      timeZone={timeZone}
                      value={message.createdAt}
                      style="day"
                      className="text-xs text-muted-foreground"
                    />
                    <ChatIconButton
                      label={t('Copy message')}
                      onClick={() => onCopy(message.text)}
                    >
                      <Copy aria-hidden />
                    </ChatIconButton>
                    <ChatIconButton
                      label={t('Unstar message')}
                      disabled={preference.isPending}
                      onClick={() =>
                        preference.mutate({
                          action: 'unstar',
                          value: message.id,
                        })
                      }
                    >
                      <StarOff aria-hidden />
                    </ChatIconButton>
                  </div>
                  <p
                    dir="auto"
                    className="mt-1 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]"
                  >
                    {message.text}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={leaving && !accessLost} onOpenChange={setLeaving}>
        <AlertDialogContent dir={direction}>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Leave this group?')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'You will lose access to this group. Earlier messages stay visible to the other members.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {statusError && (
            <p role="alert" className="text-sm text-destructive">
              {statusError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={preference.isPending}>
              {t('Cancel')}
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={preference.isPending}
              onClick={() => preference.mutate({ action: 'leave', value: '1' })}
            >
              {t('Leave group')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={!accessLost && !!deleting}
        onOpenChange={(open) =>
          !open && !mutation.isPending && setDeleting(undefined)
        }
      >
        <AlertDialogContent dir={direction}>
          <AlertDialogHeader className="text-start">
            <AlertDialogTitle>{t('Delete this message?')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('It will show as deleted to everyone in the conversation.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {mutationError && (
            <p className="text-sm text-destructive" role="alert">
              {mutationError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={mutation.isPending}>
              {t('Cancel')}
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={mutation.isPending}
              onClick={() =>
                deleting &&
                run({ action: 'delete', message: deleting, value: '' })
              }
            >
              {t('Delete message')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}

function ChatMessageEntry({
  dateSeparator,
  language,
  timeZone,
  children,
}: {
  dateSeparator?: string
  language: string
  timeZone: string
  children: ReactNode
}) {
  return (
    <>
      {dateSeparator && (
        <li className="mb-4 mt-5 flex justify-center">
          <ChatTime
            value={dateSeparator}
            language={language}
            timeZone={timeZone}
            style="day"
            className="rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-muted-foreground shadow-xs"
          />
        </li>
      )}
      {children}
    </>
  )
}
