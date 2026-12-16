import { useEffect, useMemo, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { Account, Client, ID } from '@appwrite.io/console'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SupportDesk } from '@/components/pages/support/SupportDesk'
import { useT } from '@/lib/i18n/translate'
import { pageTitle } from '@/lib/utils/page-title'

export const Route = createFileRoute('/support/$projectId')({
  ssr: false,
  head: () => ({ meta: [{ title: pageTitle('Customer support') }] }),
  component: CustomerSupport,
})

function CustomerSupport() {
  const { projectId } = Route.useParams()
  return <CustomerSession key={projectId} projectId={projectId} />
}

function CustomerSession({ projectId }: { projectId: string }) {
  const t = useT()
  const client = useMemo(
    () =>
      new Client()
        .setEndpoint(window.location.origin + '/v1')
        .setProject(projectId),
    [projectId],
  )
  const account = useMemo(() => new Account(client), [client])
  const [checking, setChecking] = useState(true)
  const [identity, setIdentity] = useState('')
  const [method, setMethod] = useState<'password' | 'email' | 'phone'>(
    'password',
  )
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [tokenId, setTokenId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let mounted = true
    void account
      .get()
      .then((user) => {
        if (mounted) setIdentity(user.$id)
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setChecking(false)
      })
    return () => {
      mounted = false
    }
  }, [account])

  async function submit() {
    setBusy(true)
    setError('')
    try {
      if (method !== 'password' && !tokenId) {
        const userId = ID.unique()
        const token =
          method === 'phone'
            ? await account.createPhoneToken({ userId, phone: phone.trim() })
            : await account.createEmailToken({ userId, email: email.trim() })
        setTokenId(token.$id)
        return
      }
      const session =
        method === 'password'
          ? await account.createEmailPasswordSession({
              email: email.trim(),
              password,
            })
          : await account.createSession({ tokenId, secret: code.trim() })
      setIdentity(session.userId)
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : t('Support request failed.'),
      )
    } finally {
      setBusy(false)
    }
  }

  if (checking)
    return (
      <main className="p-6 text-sm" role="status">
        {t('Loading…')}
      </main>
    )

  if (identity) {
    return (
      <main className="min-h-screen bg-background text-foreground">
        <div className="mx-auto flex max-w-7xl justify-end px-4 pt-4">
          <Button
            variant="ghost"
            onClick={() => {
              void account
                .deleteSession({ sessionId: 'current' })
                .then(() => {
                  setIdentity('')
                  setTokenId('')
                  setPassword('')
                  setCode('')
                })
                .catch((cause: Error) => setError(cause.message))
            }}
          >
            {t('Sign out')}
          </Button>
        </div>
        {error && (
          <p
            role="alert"
            className="mx-auto max-w-7xl px-4 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <SupportDesk
          key={identity}
          identity={identity}
          client={client}
          staff={false}
          projectId={projectId}
        />
      </main>
    )
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background p-4 text-foreground">
      <form
        className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-6"
        onSubmit={(event) => {
          event.preventDefault()
          if (!busy) void submit()
        }}
      >
        <header className="space-y-1">
          <h1 className="text-xl font-semibold">{t('Customer support')}</h1>
          <p className="text-sm text-muted-foreground">
            {t('Sign in to contact the support team.')}
          </p>
        </header>
        <div className="space-y-2">
          <Label htmlFor="support-login-method">{t('Sign-in method')}</Label>
          <select
            id="support-login-method"
            className="w-full rounded-md border border-border bg-background p-2 text-sm"
            value={method}
            disabled={busy}
            onChange={(event) => {
              const value = event.target.value
              if (
                value === 'password' ||
                value === 'email' ||
                value === 'phone'
              )
                setMethod(value)
              setTokenId('')
              setCode('')
              setError('')
            }}
          >
            <option value="password">{t('Email and password')}</option>
            <option value="email">{t('Email code')}</option>
            <option value="phone">{t('Phone code')}</option>
          </select>
        </div>
        {method === 'phone' ? (
          <div className="space-y-2">
            <Label htmlFor="support-phone">{t('Phone number')}</Label>
            <Input
              id="support-phone"
              type="tel"
              dir="ltr"
              pattern="[+][1-9][0-9]{6,14}"
              autoComplete="tel"
              placeholder="+9647700000000"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              disabled={busy || !!tokenId}
              required
            />
          </div>
        ) : (
          <div className="space-y-2">
            <Label htmlFor="support-email">{t('Email')}</Label>
            <Input
              id="support-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={busy || !!tokenId}
              required
            />
          </div>
        )}
        {method === 'password' && (
          <div className="space-y-2">
            <Label htmlFor="support-password">{t('Password')}</Label>
            <Input
              id="support-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={busy}
              required
            />
          </div>
        )}
        {tokenId && (
          <div className="space-y-2">
            <Label htmlFor="support-code">{t('One-time code')}</Label>
            <Input
              id="support-code"
              autoComplete="one-time-code"
              inputMode="numeric"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              maxLength={6}
              disabled={busy}
              required
            />
          </div>
        )}
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={busy}>
          {method !== 'password' && !tokenId ? t('Send code') : t('Sign in')}
        </Button>
      </form>
    </main>
  )
}
