import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Archive,
  BellOff,
  Bell,
  X,
  Copy,
  MessageCircle,
  PenLine,
  Pin,
  Search,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'
import { useT } from '@/lib/i18n/translate'
import { usePageDirection } from '@/lib/layout/page-direction'
import { useDisplayTimeZone } from '@/lib/timezones'
import { cn } from '@/lib/utils'
import {
  chatErrorCode,
  ChatAvatar,
  ChatEmpty,
  ChatIconButton,
  ChatTime,
} from './ChatPresentation'
import { CreateConversation, type NewConversation } from './CreateConversation'
import { emptyDraft, roomTitle, Thread } from './Thread'
import type { ChatApi, Person, Room } from './api'

const roomsPollMs = 8000
const apiIds = new WeakMap<ChatApi, number>()
let nextApiId = 0

type Folder = 'all' | 'unread' | 'archived'
type Draft = typeof emptyDraft
export type MessengerProps = {
  api: ChatApi
  me: Person
  contacts?: Person[]
  initialRoomId?: string
}

function roomById(rooms: Room[], id: string) {
  return rooms.find((room) => room.id === id)
}

function mergeRooms(old: Room[], updates: Room[]) {
  return [
    ...new Map([...old, ...updates].map((room) => [room.id, room])).values(),
  ]
}

function normalize(value: string) {
  return value.trim().normalize('NFKC').toLocaleLowerCase()
}

function unlistedRoom(id: string): Room {
  return {
    id,
    kind: 'direct',
    title: '',
    members: [],
    lastMessage: null,
    updatedAt: '',
    unread: 0,
    starredIds: [],
    pinned: false,
    blockedByMe: false,
    canSend: true,
    muted: false,
    archived: false,
    typing: [],
    readBy: [],
  }
}

export function Messenger(props: MessengerProps) {
  const mountedId = useId()
  const { api, me } = props
  let apiId = apiIds.get(api)
  if (apiId === undefined) {
    apiId = ++nextApiId
    apiIds.set(api, apiId)
  }
  const scope = JSON.stringify([mountedId, apiId, me.id])
  return <MessengerSession key={scope} {...props} scope={scope} />
}

function MessengerSession({
  api,
  me,
  contacts = [],
  initialRoomId,
  scope,
}: MessengerProps & { scope: string }) {
  const t = useT()
  const { language } = useI18n()
  const direction = usePageDirection()
  const { timeZone } = useDisplayTimeZone()
  const cache = useQueryClient()
  const [selectedId, setSelectedId] = useState(initialRoomId)
  const [folder, setFolder] = useState<Folder>('all')
  const [search, setSearch] = useState('')
  const [openCreate, setOpenCreate] = useState(false)
  const [retained, setRetained] = useState<Room[]>([])
  const [extra, setExtra] = useState<Room[]>([])
  const [moreCursor, setMoreCursor] = useState<string>()
  const [moreBusy, setMoreBusy] = useState(false)
  const [moreError, setMoreError] = useState(false)
  const [notice, setNotice] = useState('')
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [showId, setShowId] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const moreRequest = useRef(false)
  const list = useRef<HTMLDivElement>(null)
  const restoreId = useRef<string | undefined>(undefined)
  const listKey = useMemo(() => ['chat-messenger', scope, 'rooms'], [scope])
  const newest = useQuery({
    queryKey: listKey,
    queryFn: () => api.rooms(),
    refetchInterval: roomsPollMs,
    refetchOnWindowFocus: 'always',
    staleTime: 1000,
    gcTime: 0,
    retry: false,
  })
  const firstRooms = newest.data?.rooms
  const forbidden =
    newest.isError &&
    [401, 403].some((code) => code === chatErrorCode(newest.error))
  const previousPage = useRef<Room[] | undefined>(undefined)
  const [alertId, setAlertId] = useState<string>()
  const incoming = alertId && firstRooms?.find((room) => room.id === alertId)
  const showAlert =
    !forbidden &&
    incoming &&
    !incoming.muted &&
    !incoming.archived &&
    incoming.canSend &&
    incoming.unread > 0 &&
    incoming.id !== selectedId &&
    !incoming.lastMessage?.deleted

  useEffect(() => {
    if (!firstRooms || forbidden) {
      previousPage.current = undefined
      setAlertId(undefined)
      return
    }
    const previous = previousPage.current
    previousPage.current = firstRooms
    if (!previous || !selectedId) return
    const next = firstRooms.find((room) => {
      const message = room.lastMessage
      return (
        room.id !== selectedId &&
        room.unread > 0 &&
        room.canSend &&
        !room.muted &&
        !room.archived &&
        message &&
        !message.deleted &&
        message.senderId !== me.id &&
        roomById(previous, room.id)?.lastMessage?.id !== message.id
      )
    })
    if (next) setAlertId(next.id)
    else if (alertId === selectedId) setAlertId(undefined)
  }, [firstRooms, selectedId, forbidden, me.id, alertId])

  useEffect(() => {
    if (!alertId) return
    const timer = setTimeout(() => setAlertId(undefined), 6500)
    return () => clearTimeout(timer)
  }, [alertId])
  const rooms = useMemo(
    () => mergeRooms(mergeRooms(retained, extra), firstRooms ?? []),
    [extra, firstRooms, retained],
  )
  const activeRoom = selectedId
    ? (roomById(rooms, selectedId) ?? unlistedRoom(selectedId))
    : undefined
  const more =
    (moreCursor ?? (newest.data?.more ? firstRooms?.at(-1)?.id : '')) || ''

  useEffect(() => {
    if (!firstRooms) return
    setRetained((current) => mergeRooms(current, firstRooms))
  }, [firstRooms])

  useEffect(() => {
    if (!initialRoomId) return
    setSelectedId(initialRoomId)
  }, [initialRoomId])

  useEffect(() => {
    if (selectedId || !restoreId.current) return
    const target =
      [
        ...(list.current?.querySelectorAll<HTMLButtonElement>(
          '[data-chat-room]',
        ) ?? []),
      ].find((button) => button.dataset.chatRoom === restoreId.current) ??
      list.current?.querySelector<HTMLInputElement>('input')
    target?.focus({ preventScroll: true })
    restoreId.current = undefined
  }, [selectedId])

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
    },
    [],
  )

  const onRoom = useCallback(
    (room: Room) => {
      cache.setQueryData<Awaited<ReturnType<ChatApi['rooms']>>>(
        listKey,
        (data) => {
          if (!data || !roomById(data.rooms, room.id)) return data
          return { ...data, rooms: mergeRooms(data.rooms, [room]) }
        },
      )
      setExtra((items) => mergeRooms(items, [room]))
    },
    [cache, listKey],
  )

  const create = useMutation({
    mutationFn: ({ type, title, memberIds }: NewConversation) =>
      api.create(type, title, memberIds),
    onSuccess: (room) => {
      onRoom(room)
      setFolder(room.archived ? 'archived' : 'all')
      setSearch('')
      setSelectedId(room.id)
      setOpenCreate(false)
      void newest.refetch()
    },
  })

  async function loadMore() {
    if (!more || moreRequest.current) return
    moreRequest.current = true
    setMoreBusy(true)
    setMoreError(false)
    try {
      const result = await api.rooms(more)
      setExtra((items) => mergeRooms(items, result.rooms))
      setMoreCursor(result.more ? (result.rooms.at(-1)?.id ?? '') : '')
    } catch {
      setMoreError(true)
    } finally {
      moreRequest.current = false
      setMoreBusy(false)
    }
  }

  function closeRoom(roomId: string) {
    restoreId.current = roomId
    setSelectedId((current) => (current === roomId ? undefined : current))
  }

  function updateDraft(roomId: string, next: Draft, expected?: Draft) {
    setDrafts((current) => {
      const previous = Object.hasOwn(current, roomId)
        ? current[roomId]
        : emptyDraft
      if (
        expected &&
        (expected.text !== previous.text.trim() ||
          expected.replyTo !== previous.replyTo)
      )
        return current
      if (next.text || next.replyTo) return { ...current, [roomId]: next }
      const { [roomId]: _removed, ...remaining } = current
      return remaining
    })
  }

  async function copy(text: string, mine = false) {
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    try {
      await navigator.clipboard.writeText(text)
      setNotice(mine ? t('User ID copied') : t('Message copied'))
    } catch {
      if (mine) setShowId(true)
      setNotice(t('Could not copy.'))
    }
    noticeTimer.current = setTimeout(() => setNotice(''), 2600)
  }

  const getTitle = (room: Room) =>
    roomTitle(room, me.id, t('Group chat'), t('Direct message'))
  const needle = normalize(search)
  const filtered = rooms
    .filter((room) =>
      folder === 'archived'
        ? room.archived
        : !room.archived && (folder !== 'unread' || room.unread > 0),
    )
    .filter(
      (room) =>
        !needle ||
        [
          getTitle(room),
          ...room.members
            .filter((person) => person.id !== me.id)
            .map((person) => person.name),
        ].some((name) => normalize(name).includes(needle)),
    )
    .sort(
      (first, second) =>
        Number(second.pinned) - Number(first.pinned) ||
        second.updatedAt.localeCompare(first.updatedAt),
    )
  const counts = new Intl.NumberFormat(language)
  const folders = [
    ['all', t('All conversations')],
    ['unread', t('Unread chats')],
    ['archived', t('Archived chats')],
  ] as const
  const createError = create.isError
    ? t('Could not open the conversation. Check the user IDs and try again.')
    : undefined

  function showCreate() {
    create.reset()
    setOpenCreate(true)
  }

  return (
    <section
      dir={direction}
      aria-label={t('Chats')}
      className="@container/chat relative flex h-full min-h-0 min-w-0 overflow-hidden rounded-2xl border border-border bg-background shadow-sm"
    >
      <div
        ref={list}
        className={cn(
          'flex min-h-0 w-full shrink-0 flex-col bg-background @3xl/chat:w-[min(34%,340px)] @3xl/chat:min-w-64 @3xl/chat:border-e @3xl/chat:border-border/80',
          activeRoom && !forbidden && 'hidden @3xl/chat:flex',
        )}
      >
        <header className="flex h-[68px] shrink-0 items-center justify-between gap-2 px-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200">
              <MessageCircle aria-hidden className="size-[18px] stroke-[1.9]" />
            </div>
            <h2 className="truncate text-[22px] font-semibold tracking-tight">
              {t('Chats')}
            </h2>
          </div>
          <Button
            type="button"
            variant="brandCta"
            size="icon"
            className="size-10 rounded-xl"
            onClick={showCreate}
            aria-label={t('New conversation')}
            title={t('New conversation')}
            disabled={forbidden}
          >
            <PenLine aria-hidden />
          </Button>
        </header>
        <div className="shrink-0 space-y-2.5 px-3 pb-2.5 sm:px-4">
          <label className="relative block">
            <Search
              aria-hidden
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label={t('Search conversations')}
              placeholder={t('Search conversations')}
              className="min-h-10 rounded-lg bg-muted/45 ps-9 text-base sm:text-sm"
            />
          </label>
          <div
            role="group"
            aria-label={t('Conversation filters')}
            className="flex gap-1 overflow-x-auto pb-1"
          >
            {folders.map(([value, label]) => (
              <Button
                type="button"
                key={value}
                size="sm"
                variant={folder === value ? 'secondary' : 'ghost'}
                aria-pressed={folder === value}
                onClick={() => setFolder(value)}
                className={cn(
                  'min-h-9 rounded-full px-2.5 text-xs',
                  folder === value && 'ring-1 ring-border',
                )}
              >
                {value === 'archived' && (
                  <Archive aria-hidden className="size-3!" />
                )}
                {label}
              </Button>
            ))}
          </div>
        </div>
        {newest.isError && (
          <div
            className="flex shrink-0 items-center justify-between gap-2 px-4 py-1 text-xs text-destructive"
            role="alert"
          >
            {forbidden
              ? t('Chats are unavailable for this account.')
              : t('Could not refresh conversations.')}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void newest.refetch()}
            >
              {t('Retry')}
            </Button>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-3">
          {newest.isPending ? (
            <p
              className="px-2 py-6 text-center text-sm text-muted-foreground"
              role="status"
            >
              {t('Loading conversations...')}
            </p>
          ) : !forbidden && filtered.length > 0 ? (
            <ul aria-label={t('Conversations')} className="space-y-0.5">
              {filtered.map((room) => {
                const title = getTitle(room)
                const snippet = room.lastMessage?.deleted
                  ? t('Message deleted')
                  : room.lastMessage?.text || t('No messages yet')
                const selected = room.id === selectedId
                return (
                  <li key={room.id}>
                    <button
                      type="button"
                      data-chat-room={room.id}
                      aria-current={selected ? 'true' : undefined}
                      onClick={() => setSelectedId(room.id)}
                      className={cn(
                        'flex min-h-[65px] w-full min-w-0 items-center gap-2.5 rounded-[11px] border border-transparent p-2 text-start outline-none transition-colors hover:bg-muted/65 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                        selected &&
                          'border-rose-200 bg-rose-50 hover:bg-rose-50 dark:border-rose-900 dark:bg-rose-950/55 dark:hover:bg-rose-950/55',
                      )}
                    >
                      <ChatAvatar title={title} group={room.kind === 'group'} />
                      <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1.5 gap-y-0.5">
                        <span className="flex min-w-0 items-center gap-1">
                          <bdi
                            className={cn(
                              'truncate text-sm',
                              room.unread > 0 ? 'font-bold' : 'font-semibold',
                            )}
                          >
                            {title}
                          </bdi>
                          {room.pinned && (
                            <Pin
                              className="size-3 shrink-0 text-muted-foreground"
                              aria-label={t('Pinned chat')}
                              role="img"
                            />
                          )}
                          {room.muted && (
                            <BellOff
                              className="size-3 shrink-0 text-muted-foreground"
                              aria-label={t('Muted chat')}
                              role="img"
                            />
                          )}
                        </span>
                        <ChatTime
                          className="text-[10px] whitespace-nowrap text-muted-foreground"
                          value={room.updatedAt}
                          language={language}
                          timeZone={timeZone}
                        />
                        <bdi className="truncate text-xs text-muted-foreground">
                          {snippet}
                        </bdi>
                        {room.unread > 0 && (
                          <span
                            aria-label={`${t('Unread messages')}: ${counts.format(room.unread)}`}
                            className="justify-self-end rounded-full bg-rose-700 px-1.5 text-[10px] font-medium leading-[16px] text-white dark:bg-rose-300 dark:text-rose-950"
                          >
                            {room.unread > 99
                              ? `${counts.format(99)}+`
                              : counts.format(room.unread)}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            !newest.isError && (
              <ChatEmpty
                title={
                  needle
                    ? t('No matching conversations')
                    : folder === 'archived'
                      ? t('No archived chats')
                      : folder === 'unread'
                        ? t('No unread chats')
                        : t('No conversations yet')
                }
                description={
                  needle
                    ? t('Try another name or load more conversations.')
                    : folder === 'all'
                      ? t('Open a direct message or create a group chat.')
                      : t('New activity will appear in your conversation list.')
                }
                action={
                  !needle &&
                  folder === 'all' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={showCreate}
                    >
                      {t('New conversation')}
                    </Button>
                  )
                }
              />
            )
          )}
          {!forbidden && more && (
            <div className="mt-3 text-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={moreBusy}
                onClick={() => void loadMore()}
              >
                {t('Load more conversations')}
              </Button>
              {moreError && (
                <p role="alert" className="mt-1 text-xs text-destructive">
                  {t('Could not load more conversations.')}
                </p>
              )}
            </div>
          )}
        </div>
        <footer className="flex shrink-0 items-center gap-2.5 border-t border-border/70 px-3 py-2 sm:px-4">
          <ChatAvatar title={me.name || me.id} size="small" />
          <div className="min-w-0 flex-1">
            <bdi className="block truncate text-xs font-semibold">
              {me.name || t('You')}
            </bdi>
            <p className="truncate text-[11px] text-muted-foreground">
              {t('Your account')}
            </p>
            {showId && (
              <bdi className="block select-all break-all text-xs text-muted-foreground">
                {me.id}
              </bdi>
            )}
          </div>
          <ChatIconButton
            label={t('Copy my user ID')}
            onClick={() => void copy(me.id, true)}
          >
            <Copy aria-hidden />
          </ChatIconButton>
        </footer>
      </div>
      {!forbidden && activeRoom ? (
        <Thread
          key={activeRoom.id}
          api={api}
          me={me}
          scope={scope}
          initialRoom={activeRoom}
          draft={
            Object.hasOwn(drafts, activeRoom.id)
              ? drafts[activeRoom.id]
              : emptyDraft
          }
          onDraft={(next, expected) =>
            updateDraft(activeRoom.id, next, expected)
          }
          onBack={() => closeRoom(activeRoom.id)}
          onLeave={() => {
            const id = activeRoom.id
            const withoutRoom = (items: Room[]) =>
              items.filter((entry) => entry.id !== id)
            closeRoom(id)
            updateDraft(id, emptyDraft)
            setExtra(withoutRoom)
            setRetained(withoutRoom)
            setMoreCursor(undefined)
            cache.setQueryData<Awaited<ReturnType<ChatApi['rooms']>>>(
              listKey,
              (data) => data && { ...data, rooms: withoutRoom(data.rooms) },
            )
            void cache.invalidateQueries({ queryKey: listKey })
          }}
          onRoom={onRoom}
          onCopy={(text) => void copy(text)}
          direction={direction}
          language={language}
          timeZone={timeZone}
        />
      ) : (
        <div className="hidden min-w-0 flex-1 bg-muted/30 @3xl/chat:block">
          <ChatEmpty
            title={t('Your conversations')}
            description={t('Choose a chat to read and reply to messages.')}
            action={
              !forbidden && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={showCreate}
                >
                  <PenLine aria-hidden />
                  {t('New conversation')}
                </Button>
              )
            }
          />
        </div>
      )}
      {showAlert && incoming && (
        <div
          role="status"
          className="absolute inset-x-2 top-[72px] z-20 mx-auto flex max-w-sm items-center gap-1 rounded-xl border border-border bg-background p-1 shadow-lg"
        >
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-2 text-start hover:bg-muted"
            onClick={() => {
              setSelectedId(incoming.id)
              setAlertId(undefined)
            }}
          >
            <Bell
              className="size-4 shrink-0 text-rose-600 dark:text-rose-400"
              aria-hidden
            />
            <span className="shrink-0 text-xs text-muted-foreground">
              {t('New message')}
            </span>
            <bdi className="truncate text-sm font-medium">
              {roomTitle(incoming, me.id, t('Group chat'), t('Direct message'))}
            </bdi>
          </button>
          <ChatIconButton
            label={t('Dismiss notification')}
            onClick={() => setAlertId(undefined)}
          >
            <X aria-hidden />
          </ChatIconButton>
        </div>
      )}
      {openCreate && !forbidden && (
        <CreateConversation
          ownId={me.id}
          contacts={contacts}
          direction={direction}
          maxMembers={29}
          maxTitleLength={80}
          onClose={() => setOpenCreate(false)}
          onCreate={(draft) => create.mutate(draft)}
          pending={create.isPending}
          error={createError}
        />
      )}
      <div
        role="status"
        aria-live="polite"
        className={cn(
          notice
            ? 'absolute bottom-16 start-3 z-20 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium shadow-sm'
            : 'sr-only',
        )}
      >
        {notice}
      </div>
    </section>
  )
}
