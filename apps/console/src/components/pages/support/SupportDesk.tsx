import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink, Headset, MessageSquare, Plus } from 'lucide-react'
import type { Client } from '@appwrite.io/console'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/lib/i18n/translate'
import {
  supportApi,
  type SupportCenter,
  type SupportOverview,
  type SupportRoom,
} from './api'
import { ConversationPane } from './ConversationPane'
import { SupportAgents } from './SupportAgents'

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
  const [center, setCenter] = useState('')
  const [history, setHistory] = useState<SupportRoom[]>([])
  const [olderCursor, setOlderCursor] = useState<string | null | undefined>()
  const [selected, setSelected] = useState<SupportRoom | null>(null)
  const [creating, setCreating] = useState(false)
  const [centerName, setCenterName] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const desk = useQuery({
    queryKey: ['support-desk', projectId, staff, identity, center],
    queryFn: () =>
      supportApi<SupportOverview>(
        client,
        'get',
        center ? '?centerId=' + encodeURIComponent(center) : '',
      ),
    refetchInterval: 3500,
    retry: false,
  })
  const data = desk.data
  const canManage = !!data?.canManage
  const rooms = new Map(
    (data?.conversations ?? []).map((room) => [room.id, room]),
  )
  for (const room of history) {
    if (!rooms.has(room.id)) rooms.set(room.id, room)
  }
  const active = (selected && rooms.get(selected.id)) ?? selected
  const incoming = staff
    ? undefined
    : data?.conversations.find(
        (room) => room.incoming && room.id !== active?.id,
      )
  const before = olderCursor === undefined ? data?.before : olderCursor

  function switchCenter(id: string) {
    setCenter(id)
    setHistory([])
    setOlderCursor(undefined)
  }

  async function loadOlder(cursor: string) {
    const query = new URLSearchParams({ centerId: center, before: cursor })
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
      if (staff) {
        const created = await supportApi<SupportCenter>(
          client,
          'post',
          '/centers',
          { name: centerName },
        )
        switchCenter(created.id)
        setCenterName('')
      } else {
        const created = await supportApi<SupportRoom>(
          client,
          'post',
          '/conversations',
          {
            centerId: center || data!.centers[0].id,
            title: subject,
            message,
          },
        )
        setSelected(created)
        setSubject('')
        setMessage('')
      }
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
          centers={data.centers}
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
      {data && (
        <div className="grid gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
          <aside className="min-w-0 space-y-4">
            <section className="space-y-3 rounded-xl border border-border bg-card p-4">
              <Label htmlFor="support-center">{t('Support center')}</Label>
              <select
                id="support-center"
                value={center}
                className="w-full rounded-md border border-border bg-background p-2 text-sm"
                onChange={(event) => {
                  switchCenter(event.target.value)
                  setSelected(null)
                }}
              >
                <option value="">{t('All support centers')}</option>
                {data.centers.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              {(!staff || canManage) && (
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={!staff && data.centers.length === 0}
                  onClick={() => {
                    setCreating(!creating)
                    setError('')
                  }}
                >
                  <Plus className="size-4" />
                  {staff ? t('Add support center') : t('New conversation')}
                </Button>
              )}
            </section>
            <section className="rounded-xl border border-border bg-card">
              <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">
                {t('Conversations')}
              </h2>
              <div className="max-h-[31rem] overflow-y-auto">
                {[...rooms.values()].map((item) => (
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
              <h2 className="font-semibold">
                {staff ? t('Add support center') : t('New conversation')}
              </h2>
              {staff ? (
                <div className="space-y-2">
                  <Label htmlFor="support-center-name">
                    {t('Support center name')}
                  </Label>
                  <Input
                    id="support-center-name"
                    value={centerName}
                    onChange={(event) => setCenterName(event.target.value)}
                    maxLength={128}
                    required
                    dir="auto"
                  />
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="support-new-center">
                      {t('Support center')}
                    </Label>
                    <select
                      id="support-new-center"
                      className="w-full rounded-md border border-border bg-background p-2 text-sm"
                      value={center || data.centers[0]?.id}
                      onChange={(event) => switchCenter(event.target.value)}
                    >
                      {data.centers.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </div>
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
                    <Label htmlFor="support-first-message">
                      {t('Message')}
                    </Label>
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
                </>
              )}
              {error && (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  type="submit"
                  disabled={
                    busy ||
                    (staff
                      ? !centerName.trim()
                      : !subject.trim() || !message.trim())
                  }
                >
                  {staff ? t('Create') : t('Send')}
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
                  {data.centers.length === 0
                    ? t(
                        staff
                          ? 'Create a support center to start receiving messages.'
                          : 'This project has no support centers yet.',
                      )
                    : t('Select a conversation to view its messages.')}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
