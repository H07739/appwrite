import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Phone, Video, PhoneOff, Send } from 'lucide-react'
import type { Client } from '@appwrite.io/console'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/lib/i18n/translate'
import {
  conversationPath,
  supportApi,
  type Conversation,
  type SupportMessage,
  type SupportRoom,
} from './api'
import { QuickReplies } from './QuickReplies'
import { useSupportCall } from './useSupportCall'

export function ConversationPane({
  client,
  room,
  operator,
  identity,
  agentName,
  iceServers,
  onUpdate,
}: {
  client: Client
  room: SupportRoom
  operator: boolean
  identity: string
  agentName: string
  iceServers: RTCIceServer[]
  onUpdate: () => void
}) {
  const t = useT()
  const path = conversationPath(room.id)
  const details = useQuery({
    queryKey: ['support', client.config.project, operator, identity, room.id],
    queryFn: () => supportApi<Conversation>(client, 'get', path),
    refetchInterval: 1500,
    retry: false,
  })
  const call = details.data?.call ?? null
  const rtc = useSupportCall(client, room.id, iceServers, call, details.refetch)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [history, setHistory] = useState<SupportMessage[]>([])
  const [olderCursor, setOlderCursor] = useState<string | null | undefined>()
  const local = useRef<HTMLVideoElement>(null)
  const remote = useRef<HTMLVideoElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const data = details.data ?? room
  const canRespond = !operator || !data.assigned || data.agentIsMe
  const before = olderCursor === undefined ? details.data?.before : olderCursor
  const messageMap = new Map<string, SupportMessage>()
  for (const message of [...history, ...(details.data?.messages ?? [])])
    messageMap.set(message.id, message)
  const messages = [...messageMap.values()]
  const lastId = messages.at(-1)?.id

  useEffect(() => {
    if (local.current) local.current.srcObject = rtc.local
    if (remote.current) remote.current.srcObject = rtc.remote
  }, [rtc.local, rtc.remote])

  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [lastId])

  async function run(operation: () => Promise<unknown>, sync = true) {
    setBusy(true)
    setError('')
    try {
      await operation()
      if (sync) {
        await details.refetch()
        onUpdate()
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t('Support request failed.'),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="min-w-0 rounded-xl border border-border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4">
        <div>
          <h2 className="break-words font-semibold">{room.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {operator
              ? room.customer
              : data.agent || t('Waiting for a support agent')}
          </p>
        </div>
        {operator && (
          <div className="flex flex-wrap gap-2">
            {canRespond && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy || rtc.pending}
                onClick={() =>
                  void run(() =>
                    supportApi(client, 'patch', path, {
                      assigned: !data.agentIsMe,
                    }),
                  )
                }
              >
                {data.agentIsMe
                  ? t('Release conversation')
                  : t('Claim conversation')}
              </Button>
            )}
            {!data.assigned || data.agentIsMe ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!!call || busy || rtc.pending}
                  onClick={() => void rtc.start('audio')}
                >
                  <Phone className="size-4" />
                  {t('Audio call')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!!call || busy || rtc.pending}
                  onClick={() => void rtc.start('video')}
                >
                  <Video className="size-4" />
                  {t('Video call')}
                </Button>
              </>
            ) : (
              <span className="text-sm text-muted-foreground">
                {data.agent}
              </span>
            )}
          </div>
        )}
      </header>

      {(call || rtc.local || rtc.remote || rtc.pending || rtc.error) && (
        <div className="space-y-3 border-b border-border bg-muted/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium" role="status">
              {rtc.connected
                ? t('Call connected')
                : call?.state === 'ringing' && !operator
                  ? call.media === 'video'
                    ? t('Incoming video call')
                    : t('Incoming audio call')
                  : call?.state === 'ringing'
                    ? t('Calling…')
                    : t('Connecting call…')}
            </p>
            <div className="flex gap-2">
              {call?.state === 'ringing' && !operator && !rtc.local && (
                <Button
                  size="sm"
                  disabled={rtc.pending}
                  onClick={() => void rtc.start(call.media, call)}
                >
                  {t('Accept call')}
                </Button>
              )}
              {call && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={rtc.pending}
                  onClick={() => void rtc.hangUp()}
                >
                  <PhoneOff className="size-4" />
                  {t('End call')}
                </Button>
              )}
            </div>
          </div>
          {rtc.error && (
            <p className="text-sm text-destructive" role="alert">
              {rtc.error}
            </p>
          )}
          <div
            className={
              call?.media === 'video' && (rtc.local || rtc.remote)
                ? 'grid grid-cols-2 gap-3'
                : 'h-0 overflow-hidden'
            }
          >
            <video
              ref={remote}
              autoPlay
              playsInline
              className="aspect-video w-full rounded-md bg-black"
            />
            <video
              ref={local}
              autoPlay
              playsInline
              muted
              className="aspect-video w-full rounded-md bg-black"
            />
          </div>
        </div>
      )}

      <div
        ref={scroll}
        className="h-[22rem] space-y-4 overflow-y-auto p-4"
        aria-label={t('Conversation messages')}
      >
        {before && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const page = await supportApi<Conversation>(
                  client,
                  'get',
                  path + '?before=' + encodeURIComponent(before),
                )
                setHistory((existing) => [...page.messages, ...existing])
                setOlderCursor(page.before)
              }, false)
            }
          >
            {t('Load earlier messages')}
          </Button>
        )}
        {details.isPending && (
          <p className="text-sm text-muted-foreground">{t('Loading…')}</p>
        )}
        {details.isError && (
          <p className="text-sm text-destructive" role="alert">
            {details.error.message}
          </p>
        )}
        {messages.map((message) => (
          <article
            key={message.id}
            className={
              message.sender === 'agent'
                ? 'ms-auto w-fit max-w-[90%] rounded-lg border border-border bg-muted/60 px-3 py-2'
                : 'me-auto w-fit max-w-[90%] rounded-lg border border-border bg-background px-3 py-2'
            }
          >
            <div className="flex flex-wrap items-baseline gap-2 text-xs">
              <strong>{message.name}</strong>
              <time
                dateTime={message.createdAt}
                className="text-muted-foreground"
              >
                {new Date(message.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
            </div>
            <p
              className="mt-1 whitespace-pre-wrap break-words text-sm"
              dir="auto"
            >
              {message.text}
            </p>
          </article>
        ))}
      </div>
      {operator && canRespond && (
        <div className="border-t border-border px-4 pt-3">
          <QuickReplies
            projectId={client.config.project}
            identity={identity}
            agent={agentName}
            customer={room.customer}
            text={text}
            disabled={busy}
            onInsert={setText}
          />
        </div>
      )}
      <form
        className="space-y-2 p-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (canRespond && text.trim() && !busy) {
            void run(async () => {
              await supportApi(client, 'post', path + '/messages', {
                message: text,
              })
              setText('')
            })
          }
        }}
      >
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        {!canRespond && (
          <p className="text-sm text-muted-foreground">
            {t('Another agent is handling this conversation.')}
          </p>
        )}
        <div className="flex items-end gap-2">
          <Textarea
            aria-label={t('Message')}
            placeholder={t('Write a message')}
            dir="auto"
            rows={2}
            maxLength={4000}
            value={text}
            onChange={(event) => setText(event.target.value)}
            disabled={!canRespond || busy}
          />
          <Button type="submit" disabled={!canRespond || busy || !text.trim()}>
            <Send className="size-4" />
            {t('Send')}
          </Button>
        </div>
      </form>
    </section>
  )
}
