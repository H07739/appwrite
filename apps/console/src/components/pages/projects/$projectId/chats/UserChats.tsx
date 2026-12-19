import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Account, ID } from '@appwrite.io/console'
import { Check, Link2, LogOut, MessagesSquare } from 'lucide-react'
import { createUserProjectClient } from '@/lib/appwrite/sdk'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import { copyToClipboard } from '@/lib/utils/context-menu'
import {
  normalizeOtpDigits,
  normalizeSupportPhone,
} from '@/components/pages/support/otp-input'
import { chatApi, type Person, type ChatApi } from './api'
import { Messenger } from './Messenger'

function Login({
  account,
  projectId,
  onLogin,
}: {
  account: Account
  projectId: string
  onLogin: () => Promise<void>
}) {
  const t = useT()
  const [method, setMethod] = useState<'password' | 'email' | 'phone'>(
    'password',
  )
  const [target, setTarget] = useState('')
  const [secret, setSecret] = useState('')
  const [token, setToken] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (method === 'password') {
        await account.createEmailPasswordSession({
          email: target.trim(),
          password: secret,
        })
      } else if (token) {
        await account.createSession({
          tokenId: token,
          secret: normalizeOtpDigits(secret).trim(),
        })
      } else {
        const userId = ID.unique()
        const challenge =
          method === 'email'
            ? await account.createEmailToken({ userId, email: target.trim() })
            : await account.createPhoneToken({
                userId,
                phone: normalizeSupportPhone(target),
              })
        setToken(challenge.$id)
        setSecret('')
        return
      }
      setSecret('')
      await onLogin()
    } catch (cause) {
      setError(getErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid min-h-full place-items-center bg-muted/30 p-4">
      <form
        className="grid w-full max-w-sm gap-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-7"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <header className="grid justify-items-center gap-2 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground">
            <MessagesSquare aria-hidden />
          </span>
          <h1 className="text-xl font-semibold">{t('Sign in to chats')}</h1>
          <p
            className="max-w-full break-all font-mono text-xs text-muted-foreground"
            dir="ltr"
          >
            {projectId}
          </p>
        </header>
        <fieldset className="grid gap-4" disabled={busy}>
          {!token && (
            <>
              <label className="grid gap-1.5 text-sm">
                {t('Sign-in method')}
                <select
                  className="h-10 w-full rounded-md border bg-background px-2"
                  value={method}
                  onChange={(e) => {
                    setMethod(e.target.value as typeof method)
                    setTarget('')
                    setSecret('')
                    setError('')
                  }}
                >
                  <option value="password">{t('Email and password')}</option>
                  <option value="email">{t('Email verification code')}</option>
                  <option value="phone">{t('Phone verification code')}</option>
                </select>
              </label>
              <label className="grid gap-1.5 text-sm">
                {method === 'phone' ? t('Phone number') : t('Email')}
                <Input
                  required
                  dir="ltr"
                  type={method === 'phone' ? 'tel' : 'email'}
                  autoComplete={method === 'phone' ? 'tel' : 'username'}
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                />
              </label>
              {method !== 'password' && (
                <p className="text-xs text-muted-foreground">
                  {t(
                    'A verification code may create a project account if you are new. The chosen method must be enabled for this project.',
                  )}
                </p>
              )}
            </>
          )}
          {(method === 'password' || token) && (
            <label className="grid gap-1.5 text-sm">
              {token ? t('Verification code') : t('Password')}
              <Input
                required
                dir="ltr"
                type={token ? 'text' : 'password'}
                inputMode={token ? 'numeric' : undefined}
                autoComplete={token ? 'one-time-code' : 'current-password'}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
              />
            </label>
          )}
          {error && (
            <p role="alert" className="break-words text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit">
            {method === 'password' || token ? t('Sign in') : t('Send code')}
          </Button>
          {token && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setToken('')
                setSecret('')
                setError('')
              }}
            >
              {t('Back')}
            </Button>
          )}
        </fieldset>
      </form>
    </div>
  )
}

function ChatWindow({
  api,
  me,
  contact,
  onSignOut,
}: {
  api: ChatApi
  me: Person
  contact?: string
  onSignOut: () => Promise<void>
}) {
  const t = useT()
  const [invite, setInvite] = useState(contact !== me.id ? contact : undefined)
  const [selected, setSelected] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const link = new URL(window.location.pathname, window.location.origin)
  link.searchParams.set('with', me.id)

  function dismiss() {
    setInvite(undefined)
    setError('')
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname,
    )
  }
  async function start() {
    if (!invite || busy) return
    setBusy(true)
    setError('')
    try {
      const room = await api.create('direct', '', [invite])
      setSelected(room.id)
      dismiss()
    } catch (cause) {
      setError(getErrorMessage(cause))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mx-auto flex h-full max-w-[96rem] flex-col gap-2 p-2 sm:gap-4 sm:p-4">
      <header className="flex items-center gap-2">
        <MessagesSquare className="size-5 shrink-0 text-primary" aria-hidden />
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold sm:text-base">
          <bdi>{me.name}</bdi>
        </h1>
        <Button
          type="button"
          size="sm"
          variant="outline"
          title={t('Copy my chat link')}
          onClick={async () =>
            setCopied(
              await copyToClipboard(t('Copy link'), link.href, {
                showToast: false,
              }),
            )
          }
        >
          {copied ? <Check aria-hidden /> : <Link2 aria-hidden />}
          {copied ? t('Link copied') : t('Copy my chat link')}
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={t('Sign out')}
          title={t('Sign out')}
          onClick={() => void onSignOut()}
        >
          <LogOut aria-hidden />
        </Button>
      </header>
      {invite ? (
        <section className="m-auto grid w-full max-w-sm gap-4 rounded-2xl border bg-card p-5">
          <h2 className="font-semibold">{t('Open a private chat?')}</h2>
          <p className="break-all text-sm">
            <bdi>{invite}</bdi>
          </p>
          <p className="text-sm text-muted-foreground">
            {t(
              'If you continue, this person will see your display name and user ID.',
            )}
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="button" disabled={busy} onClick={() => void start()}>
            {t('Open chat')}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={dismiss}
          >
            {t('Cancel')}
          </Button>
        </section>
      ) : (
        <div className="min-h-0 flex-1">
          <Messenger me={me} api={api} initialRoomId={selected} />
        </div>
      )}
    </div>
  )
}

function Session({
  projectId,
  contact,
}: {
  projectId: string
  contact?: string
}) {
  const t = useT()
  const client = useMemo(() => createUserProjectClient(projectId), [projectId])
  const account = useMemo(() => new Account(client), [client])
  const api = useMemo(() => chatApi(client), [client])
  const availability = useQuery({
    queryKey: ['chat-availability', projectId],
    queryFn: () => api.status(),
    refetchInterval: 30000,
    refetchOnWindowFocus: 'always',
    retry: false,
    gcTime: 0,
  })
  const enabled = availability.data?.enabled
  const [me, setMe] = useState<Person | null>()
  const [error, setError] = useState('')
  async function identify() {
    const current = await account.get()
    setMe({ id: current.$id, name: current.name || current.$id })
  }
  useEffect(() => {
    if (!enabled) return
    let mounted = true
    let generation = 0
    const refresh = () => {
      if (document.hidden) return
      const ticket = ++generation
      void account
        .get()
        .then((current) => {
          if (mounted && ticket === generation)
            setMe({ id: current.$id, name: current.name || current.$id })
        })
        .catch(() => {
          if (mounted && ticket === generation) setMe(null)
        })
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => {
      mounted = false
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [account, enabled])
  async function logout() {
    try {
      await account.deleteSession({ sessionId: 'current' })
      setMe(null)
      setError('')
    } catch (cause) {
      setError(getErrorMessage(cause))
    }
  }
  if (!enabled)
    return (
      <main className="grid h-dvh place-content-center justify-items-center gap-4 bg-background p-5 text-center">
        <MessagesSquare className="size-9 text-muted-foreground" aria-hidden />
        <h1 className="text-lg font-semibold">{t('Chats')}</h1>
        <p role="status" className="text-sm">
          {availability.isPending
            ? t('Loading…')
            : availability.error
              ? t('Could not load chat settings.')
              : t('User chats are paused for this project.')}
        </p>
        {!availability.isPending && (
          <Button
            variant="outline"
            disabled={availability.isFetching}
            onClick={() => void availability.refetch()}
          >
            {t('Retry')}
          </Button>
        )}
      </main>
    )
  return (
    <main className="h-dvh bg-background text-foreground">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {me === undefined ? (
        <p className="p-5" role="status">
          {t('Loading…')}
        </p>
      ) : me ? (
        <ChatWindow
          key={me.id}
          api={api}
          me={me}
          contact={contact}
          onSignOut={logout}
        />
      ) : (
        <Login projectId={projectId} account={account} onLogin={identify} />
      )}
    </main>
  )
}

export function UserChats(props: { projectId: string; contact?: string }) {
  const t = useT()
  if (
    props.projectId.toLowerCase() === 'console' ||
    !/^[a-zA-Z0-9][\w.-]{0,35}$/.test(props.projectId)
  )
    return <p role="alert">{t('Invalid project ID')}</p>
  return <Session {...props} />
}
