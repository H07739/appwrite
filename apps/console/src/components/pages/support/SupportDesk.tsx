import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink, Headset, MessageSquare, Plus } from 'lucide-react'
import { AppwriteException, type Client } from '@appwrite.io/console'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/lib/i18n/translate'
import {
  CALL_CENTER_API_ID,
  CALL_CENTER_OVERVIEW_OPERATION_ID,
} from '@/lib/api-explorer/call-center-spec'
import { supportApi, type SupportOverview, type SupportRoom } from './api'
import { filterRooms } from './quick-replies'
import { ConversationPane } from './ConversationPane'
import { SupportAgents } from './SupportAgents'
import { SupportCallSettings } from './SupportCallSettings'

export function SupportDesk({
  client,
  staff,
  projectId,
  identity,
}: {
  client: Client
  staff: boolean
  projectId: string
  identity: string
}) {
  const t = useT()
  const [roomQuery, setRoomQuery] = useState('')
  const [queue, setQueue] = useState('all')
  const [history, setHistory] = useState<SupportRoom[]>([])
  const [olderCursor, setOlderCursor] = useState<string | null | undefined>()
  const [selected, setSelected] = useState<SupportRoom | null>(null)
  const [creating, setCreating] = useState(false)
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const desk = useQuery({
    queryKey: ['support-desk', projectId, staff, identity],
    queryFn: () => supportApi<SupportOverview>(client, 'get'),
    refetchInterval: (query) => (query.state.data?.canManage ? false : 3500),
    retry: false,
  })
  const unauthorized =
    desk.error instanceof AppwriteException && desk.error.code === 401
  const data = unauthorized ? undefined : desk.data
  const canManage = !!data?.canManage
  const rooms = new Map(
    (data?.conversations ?? []).map((room) => [room.id, room]),
  )
  for (const room of history) {
    if (!rooms.has(room.id)) rooms.set(room.id, room)
  }
  const loaded = [...rooms.values()]
  const visible = staff ? filterRooms(loaded, roomQuery, queue) : loaded
  const active = (selected && rooms.get(selected.id)) ?? selected
  const incoming = staff
    ? undefined
    : data?.conversations.find(
        (room) => room.incoming && room.id !== active?.id,
      )
  const before = olderCursor === undefined ? data?.before : olderCursor

  async function loadOlder(cursor: string) {
    const query = new URLSearchParams({ before: cursor })
    setBusy(true)
    setError('')
    try {
      const older = await supportApi<SupportOverview>(
        client,
        'get',
        '?' + query,
      )
      setHistory((current) => [...current, ...older.conversations])
      setOlderCursor(older.before)
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t('Support request failed.'),
      )
    } finally {
      setBusy(false)
    }
  }

  async function create() {
    setBusy(true)
    setError('')
    try {
      const created = await supportApi<SupportRoom>(
        client,
        'post',
        '/conversations',
        { title: subject, message },
      )
      setSelected(created)
      setSubject('')
      setMessage('')
      setCreating(false)
      await desk.refetch()
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t('Support request failed.'),
      )
    } finally {
      setBusy(false)
    }
  }

  if (!staff && data?.employee) {
    return (
      <section className="mx-auto max-w-lg space-y-3 p-6">
        <h1 className="text-xl font-semibold">{t('Call center sign-in')}</h1>
        <p className="text-sm text-muted-foreground">
          {t(
            'This is a call center account. Open the agent workspace to assist customers.',
          )}
        </p>
        <Button asChild>
          <a href={'/support-agent/' + encodeURIComponent(projectId)}>
            {t('Open agent sign-in page')}
          </a>
        </Button>
      </section>
    )
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="rounded-lg border border-border bg-card p-2.5">
            <Headset className="size-6" aria-hidden />
          </div>
          <div>
            <h1 className="text-2xl font-semibold">{t('Customer support')}</h1>
            {data && (
              <p className="mt-1 text-sm text-muted-foreground">{data.name}</p>
            )}
          </div>
        </div>
        {staff && canManage && (
          <div className="flex flex-wrap gap-2">
            <SupportCallSettings
              client={client}
              projectId={projectId}
              identity={identity}
            />
            <Button asChild variant="outline">
              <Link
                to="/projects/$projectId/playground"
                params={{ projectId }}
                search={{
                  service: CALL_CENTER_API_ID,
                  operation: CALL_CENTER_OVERVIEW_OPERATION_ID,
                }}
              >
                {t('Playground')}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <a
                href={'/support/' + encodeURIComponent(projectId)}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink className="size-4" />
                {t('Open customer support page')}
              </a>
            </Button>
            <Button asChild variant="outline">
              <a
                href={'/support-agent/' + encodeURIComponent(projectId)}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink className="size-4" />
                {t('Open agent sign-in page')}
              </a>
            </Button>
          </div>
        )}
      </header>
      {canManage && data && (
        <SupportAgents
          client={client}
          projectId={projectId}
          identity={identity}
        />
      )}

      {incoming && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 p-3"
          role="status"
        >
          <p className="text-sm font-medium">
            {t('Incoming support call')} · {incoming.agent}
          </p>
          <Button
            size="sm"
            onClick={() => {
              setSelected(incoming)
              setCreating(false)
            }}
          >
            {t('Open conversation')}
          </Button>
        </div>
      )}

      {desk.isError && (
        <p
          className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
          role="alert"
        >
          {desk.error.message}
        </p>
      )}
      {desk.isPending && (
        <p className="text-sm text-muted-foreground" role="status">
          {t('Loading…')}
        </p>
      )}
      {data && !canManage && (
        <div className="grid gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
          <aside className="min-w-0 space-y-4">
            {!staff && (
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  setCreating(!creating)
                  setError('')
                }}
              >
                <Plus className="size-4" />
                {t('New conversation')}
              </Button>
            )}
            <section className="rounded-xl border border-border bg-card">
              <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">
                {t('Conversations')}
              </h2>
              <div className="max-h-[31rem] overflow-y-auto">
                {staff && (
                  <div className="space-y-2 border-b p-3">
                    <Input
                      type="search"
                      placeholder={t('Search conversations')}
                      aria-label={t('Search conversations')}
                      value={roomQuery}
                      onInput={(event) =>
                        setRoomQuery(event.currentTarget.value)
                      }
                    />
                    <select
                      aria-label={t('Conversation queue')}
                      className="h-10 w-full rounded-md border bg-background px-2 text-sm"
                      value={queue}
                      onChange={(event) => setQueue(event.target.value)}
                    >
                      <option value="all">
                        {t('All conversations')} ({loaded.length})
                      </option>
                      <option value="waiting">
                        {t('Unassigned')} (
                        {loaded.filter((room) => !room.assigned).length})
                      </option>
                      <option value="mine">
                        {t('Assigned to me')} (
                        {loaded.filter((room) => room.agentIsMe).length})
                      </option>
                    </select>
                    {loaded.length > 0 && !visible.length && (
                      <p
                        role="status"
                        className="text-sm text-muted-foreground"
                      >
                        {t('No matches in loaded conversations.')}
                      </p>
                    )}
                  </div>
                )}
                {visible.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={item.id === active?.id}
                    onClick={() => {
                      setSelected(item)
                      setCreating(false)
                    }}
                    className="block w-full border-b border-border px-4 py-3 text-start last:border-0 hover:bg-muted/60 aria-pressed:bg-muted"
                  >
                    <span className="block truncate text-sm font-medium">
                      {item.title}
                    </span>
                    <span className="mt-1 block truncate text-xs text-muted-foreground">
                      {staff
                        ? item.customer
                        : item.agent || t('Waiting for a support agent')}
                      {staff && item.agent ? ' · ' + item.agent : ''}
                    </span>
                  </button>
                ))}
                {before && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="m-2"
                    disabled={busy}
                    onClick={() => void loadOlder(before)}
                  >
                    {t('Load earlier conversations')}
                  </Button>
                )}
                {!creating && error && (
                  <p className="p-3 text-sm text-destructive" role="alert">
                    {error}
                  </p>
                )}
                {rooms.size === 0 && (
                  <p className="p-4 text-sm text-muted-foreground">
                    {t('No conversations yet.')}
                  </p>
                )}
              </div>
            </section>
          </aside>

          {creating ? (
            <form
              className="h-fit space-y-4 rounded-xl border border-border bg-card p-5"
              onSubmit={(event) => {
                event.preventDefault()
                if (!busy) void create()
              }}
            >
              <h2 className="font-semibold">{t('New conversation')}</h2>
              <div className="space-y-2">
                <Label htmlFor="support-subject">{t('Subject')}</Label>
                <Input
                  id="support-subject"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  maxLength={160}
                  required
                  dir="auto"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="support-first-message">{t('Message')}</Label>
                <Textarea
                  id="support-first-message"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  maxLength={4000}
                  rows={5}
                  required
                  dir="auto"
                />
              </div>
              {error && (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  type="submit"
                  disabled={busy || !subject.trim() || !message.trim()}
                >
                  {t('Send')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCreating(false)}
                >
                  {t('Cancel')}
                </Button>
              </div>
            </form>
          ) : active ? (
            <ConversationPane
              key={active.id}
              client={client}
              room={active}
              operator={staff}
              agentName={data.name}
              identity={identity}
              iceServers={data.iceServers}
              onUpdate={() => void desk.refetch()}
            />
          ) : (
            <div className="grid min-h-64 place-items-center rounded-xl border border-dashed border-border p-6 text-center">
              <div className="space-y-3">
                <MessageSquare
                  className="mx-auto size-8 text-muted-foreground"
                  aria-hidden
                />
                <p className="text-sm text-muted-foreground">
                  {t('Select a conversation to view its messages.')}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
