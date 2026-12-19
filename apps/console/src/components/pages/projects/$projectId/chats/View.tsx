import { useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { BookOpen, Check, Code2, Copy, Download } from 'lucide-react'
import { useAuth } from '@/components/global/auth/RequireAuth'
import { Button } from '@/components/ui/button'
import { getProjectApiEndpoint, sdk } from '@/lib/appwrite/sdk'
import {
  CHATS_API_ID,
  chatOpenApi,
  chatWebSocketUrl,
} from '@/lib/api-explorer/chats-spec'
import clientSource from '@/lib/chats/appwrite-chats.mjs?raw'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import { copyToClipboard } from '@/lib/utils/context-menu'

type Settings = { enabled: boolean; revision: number }

function CopyValue({ value, label }: { value: string; label: string }) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        if (await copyToClipboard(label, value)) {
          setCopied(true)
          setTimeout(() => setCopied(false), 1800)
        }
      }}
    >
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      {copied ? t('Copied') : label}
    </Button>
  )
}

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function View({ projectId }: { projectId: string }) {
  const t = useT()
  const { account } = useAuth()
  const [example, setExample] = useState<'browser' | 'jwt' | 'curl'>('browser')
  const endpoint = getProjectApiEndpoint(projectId).replace(/\/+$/, '')
  const api = useMemo(() => {
    const client = sdk.forProject(projectId).project.client
    return (data?: Settings): Promise<Settings> =>
      client.call(
        data ? 'put' : 'get',
        new URL(client.config.endpoint + '/chats/settings'),
        { 'X-Appwrite-Project': projectId, 'content-type': 'application/json' },
        data ?? {},
      )
  }, [projectId])
  const settings = useQuery({
    queryKey: ['chats-settings', projectId, account?.$id],
    queryFn: () => api(),
    enabled: Boolean(account),
    retry: false,
    gcTime: 0,
  })
  const save = useMutation({
    mutationFn: (values: Settings) => api(values),
    onSettled: async () => {
      await settings.refetch()
    },
  })
  const data = settings.data
  const code =
    example === 'curl'
      ? [
          'curl "' + endpoint + '/chats" \\',
          '  -H "X-Appwrite-Project: ' + projectId + '" \\',
          '  -H "X-Appwrite-JWT: $USER_JWT"',
        ].join('\n')
      : [
          "import { createChats } from './appwrite-chats.mjs'",
          '',
          'const chats = createChats({',
          '  endpoint: ' + JSON.stringify(endpoint) + ',',
          '  projectId: ' + JSON.stringify(projectId) + ',',
          ...(example === 'jwt'
            ? ['  getJWT: async () => (await account.createJWT()).jwt,']
            : []),
          '})',
          '',
          "const room = await chats.direct('OTHER_USER_ID')",
          'const stop = chats.subscribe(event => {',
          "  if (event.type === 'message.created') console.log(event.message)",
          '}, {',
          '  roomId: room.id,',
          '  onReady: async () => console.log(await chats.messages(room.id)),',
          '  onError: console.error,',
          '})',
          '',
          'const send = text => chats.send(room.id, text)',
          '// Call stop() when leaving the conversation.',
        ].join('\n')

  return (
    <section className="mx-auto grid w-full min-w-0 max-w-4xl gap-5 p-4 sm:p-7">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl space-y-1">
          <h1 className="text-xl font-semibold">{t('Chat API')}</h1>
          <p className="text-sm text-muted-foreground">
            {t(
              'Add direct and group conversations to your own app. Your app controls the interface and Appwrite stores the messages.',
            )}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link
            to="/projects/$projectId/playground"
            params={{ projectId }}
            search={{ service: CHATS_API_ID, operation: 'listChatRooms' }}
          >
            <BookOpen aria-hidden />
            {t('API documentation')}
          </Link>
        </Button>
      </header>
      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:p-5">
        {settings.isPending ? (
          <p role="status">{t('Loading…')}</p>
        ) : settings.isError ? (
          <div role="alert">
            <p>{getErrorMessage(settings.error)}</p>
            <Button
              type="button"
              variant="outline"
              onClick={() => void settings.refetch()}
            >
              {t('Retry')}
            </Button>
          </div>
        ) : (
          data && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-lg space-y-1">
                <h2 role="status" className="font-medium">
                  {data.enabled ? t('Chat API enabled') : t('Chat API paused')}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {t(
                    'Only signed-in project users can participate. Pausing stops access and preserves existing messages.',
                  )}
                </p>
              </div>
              <Button
                type="button"
                variant={data.enabled ? 'outline' : 'default'}
                disabled={settings.isFetching || save.isPending}
                onClick={() =>
                  save.mutate({
                    enabled: !data.enabled,
                    revision: data.revision,
                  })
                }
              >
                {data.enabled ? t('Pause Chat API') : t('Enable Chat API')}
              </Button>
            </div>
          )
        )}
        {save.error && (
          <p className="text-sm text-destructive" role="alert">
            {getErrorMessage(save.error)}
          </p>
        )}
      </div>
      <section className="grid min-w-0 gap-4 rounded-xl border bg-card p-4 sm:p-5">
        <h2 className="font-semibold">{t('Connect your application')}</h2>
        {[
          [t('Chat endpoint'), endpoint + '/chats'],
          [t('WebSocket endpoint'), chatWebSocketUrl(endpoint, projectId)],
          [t('Project ID'), projectId],
        ].map(([label, value]) => (
          <div
            key={label}
            className="flex flex-wrap items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">{label}</div>
              <code dir="ltr" className="select-all break-all text-sm">
                {value}
              </code>
            </div>
            <CopyValue value={value} label={t('Copy')} />
          </div>
        ))}
        <p className="text-sm text-muted-foreground">
          {t(
            'Use WebSocket for live events and REST to send messages and fetch history. Omit roomId to follow all your conversations. Call stop() on sign-out.',
          )}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            <Code2 aria-hidden className="size-4" />
            {t('Integration example')}
          </h3>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                download(
                  'chats.openapi.json',
                  JSON.stringify(chatOpenApi(endpoint, projectId), null, 2),
                  'application/json',
                )
              }
            >
              <Download aria-hidden />
              {t('Download OpenAPI')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                download('appwrite-chats.mjs', clientSource, 'text/javascript')
              }
            >
              <Download aria-hidden />
              {t('Download JavaScript client')}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['browser', 'jwt', 'curl'] as const).map((key) => (
            <Button
              type="button"
              size="sm"
              key={key}
              aria-pressed={example === key}
              variant={example === key ? 'default' : 'outline'}
              onClick={() => setExample(key)}
            >
              {key === 'browser'
                ? t('Browser session')
                : key === 'jwt'
                  ? 'JavaScript · JWT'
                  : 'cURL'}
            </Button>
          ))}
        </div>
        <div className="space-y-2 text-sm text-muted-foreground">
          {example !== 'curl' && (
            <p>
              {t(
                'Save the client next to your script. Sign in with Appwrite Auth, then replace OTHER_USER_ID with another user ID in this project.',
              )}
            </p>
          )}
          <p>
            {example === 'browser'
              ? t(
                  'Register your web app as a platform and allow session cookies. For cross-site requests with blocked cookies, use JWT.',
                )
              : example === 'jwt'
                ? t(
                    'Use the signed-in Appwrite Account instance as account. Provide a fresh user JWT when the token expires.',
                  )
                : t(
                    'Set USER_JWT to a temporary token from the signed-in app user. This example lists their conversations.',
                  )}
          </p>
          <p>
            {t(
              'Never embed a project API key in your app. Only participants can read their conversations.',
            )}
          </p>
        </div>
        <pre
          dir="ltr"
          className="max-w-full overflow-auto rounded-lg bg-muted p-4 text-left text-xs leading-6"
        >
          <code>{code}</code>
        </pre>
        <div className="justify-self-start">
          <CopyValue key={example} value={code} label={t('Copy example')} />
        </div>
      </section>
    </section>
  )
}
