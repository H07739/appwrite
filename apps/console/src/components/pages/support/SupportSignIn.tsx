import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, KeyRound, Mail, Smartphone } from 'lucide-react'
import { Account, Client, ID } from '@appwrite.io/console'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useT } from '@/lib/i18n/translate'
import { SupportDesk } from './SupportDesk'
import { AgentSignInFrame } from './AgentSignInFrame'
import { normalizeOtpDigits, normalizeSupportPhone } from './otp-input'
import { supportApi, type SupportOverview } from './api'

export function SupportSignIn({
  projectId,
  agent = false,
}: {
  projectId: string
  agent?: boolean
}) {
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
    agent ? 'phone' : 'password',
  )
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [tokenId, setTokenId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [delivery, setDelivery] = useState('unknown')

  const workspaceTitle = agent
    ? t('Call center sign-in')
    : t('Customer support')

  async function checkAgent() {
    if (!agent) return true
    const result = await supportApi<SupportOverview>(client, 'get')
    return result.employee
  }

  useEffect(() => {
    let mounted = true
    void account
      .get()
      .then(async (user) => {
        if ((await checkAgent()) && mounted) setIdentity(user.$id)
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setChecking(false)
      })
    return () => {
      mounted = false
    }
  }, [account, agent])

  useEffect(() => {
    if (!agent || method !== 'phone' || !tokenId || identity) return

    let active = true
    let attempts = 0
    let timer: ReturnType<typeof setTimeout>
    async function refreshDelivery() {
      try {
        const result = await supportApi<{ status: string }>(
          client,
          'get',
          '/phone-otp/' + encodeURIComponent(tokenId) + '/delivery',
        )
        if (!active) return
        if (result.status !== 'unknown') setDelivery(result.status)
        if (result.status !== 'pending' && result.status !== 'unknown') return
      } catch {
        if (!active) return
      }
      if (++attempts < 60) timer = setTimeout(refreshDelivery, 3000)
      else
        setDelivery((status) => (status === 'pending' ? 'unconfirmed' : status))
    }
    void refreshDelivery()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [agent, client, identity, method, tokenId])

  function changeMethod(next: 'password' | 'email' | 'phone') {
    setMethod(next)
    setTokenId('')
    setCode('')
    setDelivery('unknown')
    setError('')
  }

  async function requestCode() {
    const userId = ID.unique()
    const number = agent ? normalizeSupportPhone(phone) : phone.trim()
    if (method === 'phone' && !/^\+[1-9]\d{6,14}$/.test(number)) {
      throw new Error(t('Enter a valid phone number with its country code.'))
    }
    const token: { $id: string } = agent
      ? await client.call(
          'post',
          new URL(
            client.config.endpoint +
              '/account/tokens/' +
              (method === 'phone' ? 'phone' : 'email'),
          ),
          {
            'content-type': 'application/json',
            'X-Appwrite-Project': projectId,
          },
          method === 'phone'
            ? { userId, phone: number, supportAgent: true }
            : { userId, email: email.trim(), supportAgent: true },
        )
      : method === 'phone'
        ? await account.createPhoneToken({ userId, phone: number })
        : await account.createEmailToken({ userId, email: email.trim() })
    setDelivery('pending')
    setCode('')
    setTokenId(token.$id)
  }

  async function submit(resend = false) {
    setBusy(true)
    setError('')
    try {
      if (method !== 'password' && (!tokenId || resend)) {
        await requestCode()
        return
      }
      const session =
        method === 'password'
          ? await account.createEmailPasswordSession({
              email: email.trim(),
              password,
            })
          : await account.createSession({
              tokenId,
              secret: normalizeOtpDigits(code).trim(),
            })
      if (!(await checkAgent())) {
        await account.deleteSession({ sessionId: 'current' })
        throw new Error(t('Sign in with a registered call center account.'))
      }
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
          staff={agent}
          projectId={projectId}
        />
      </main>
    )
  }

  const deliveryMessage =
    delivery === 'sent'
      ? t('The messaging provider accepted your code.')
      : delivery === 'failed'
        ? t(
            'The phone code could not be sent. Try again or use your registered email.',
          )
        : delivery === 'unconfirmed'
          ? t(
              'Delivery could not be confirmed. Check your messages before asking for another code.',
            )
          : delivery === 'pending'
            ? t('Sending your code…')
            : ''

  const form = (
    <form
      className={
        agent
          ? 'space-y-5'
          : 'w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-6'
      }
      onSubmit={(event) => {
        event.preventDefault()
        if (!busy) void submit()
      }}
    >
      <header className={agent ? 'mb-3 space-y-3' : 'space-y-1'}>
        <h1
          className={
            agent
              ? 'text-3xl leading-tight font-semibold tracking-tight sm:text-[34px]'
              : 'text-xl font-semibold'
          }
        >
          {tokenId && agent ? t('Verify your sign-in') : workspaceTitle}
        </h1>
        <p
          className={
            agent
              ? 'text-sm leading-6 text-slate-300'
              : 'text-sm text-muted-foreground'
          }
        >
          {tokenId && agent ? (
            <>
              {t(
                method === 'phone'
                  ? 'Enter the code for this phone number'
                  : 'Enter the code for this email address',
              )}{' '}
              <bdi className="font-medium text-teal-200">
                {method === 'phone'
                  ? normalizeSupportPhone(phone)
                  : email.trim()}
              </bdi>
            </>
          ) : agent ? (
            t(
              'Sign in using the email or phone registered by your administrator.',
            )
          ) : (
            t('Sign in to contact the support team.')
          )}
        </p>
      </header>

      {agent && !tokenId && (
        <div
          aria-label={t('Sign-in method')}
          role="group"
          className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#0a1321] p-1.5"
        >
          <button
            type="button"
            aria-pressed={method === 'phone'}
            onClick={() => changeMethod('phone')}
            disabled={busy}
            className="flex items-center justify-center gap-2 rounded-lg px-2 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-teal-300 aria-pressed:bg-[#203749] aria-pressed:text-teal-100"
          >
            <Smartphone aria-hidden className="size-4" />
            {t('Phone')}
          </button>
          <button
            type="button"
            aria-pressed={method === 'email'}
            onClick={() => changeMethod('email')}
            disabled={busy}
            className="flex items-center justify-center gap-2 rounded-lg px-2 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-teal-300 aria-pressed:bg-[#203749] aria-pressed:text-teal-100"
          >
            <Mail aria-hidden className="size-4" />
            {t('Email')}
          </button>
        </div>
      )}

      {!agent && (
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
                changeMethod(value)
            }}
          >
            <option value="password">{t('Email and password')}</option>
            <option value="email">{t('Email code')}</option>
            <option value="phone">{t('Phone code')}</option>
          </select>
        </div>
      )}

      {(!agent || !tokenId) && (
        <div className="space-y-2">
          <Label
            htmlFor={method === 'phone' ? 'support-phone' : 'support-email'}
          >
            {t(method === 'phone' ? 'Phone number' : 'Email')}
          </Label>
          {method === 'phone' ? (
            <Input
              id="support-phone"
              type="tel"
              dir="ltr"
              pattern={agent ? undefined : '[+][1-9][0-9]{6,14}'}
              autoComplete="tel"
              placeholder="+964 770 000 0000"
              className={
                agent
                  ? 'h-12 rounded-xl border-white/15 bg-[#091321] text-white placeholder:text-slate-500 focus-visible:border-teal-300 focus-visible:ring-teal-300/30'
                  : undefined
              }
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              disabled={busy || !!tokenId}
              required
            />
          ) : (
            <Input
              id="support-email"
              type="email"
              dir="ltr"
              autoComplete="email"
              placeholder={agent ? 'name@example.com' : undefined}
              className={
                agent
                  ? 'h-12 rounded-xl border-white/15 bg-[#091321] text-white placeholder:text-slate-500 focus-visible:border-teal-300 focus-visible:ring-teal-300/30'
                  : undefined
              }
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={busy || !!tokenId}
              required
            />
          )}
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
            dir="ltr"
            autoComplete="one-time-code"
            inputMode="numeric"
            value={code}
            onChange={(event) =>
              setCode(
                agent
                  ? normalizeOtpDigits(event.target.value)
                      .replace(/\D/g, '')
                      .slice(0, 6)
                  : event.target.value,
              )
            }
            maxLength={6}
            pattern={agent ? '[0-9]{6}' : undefined}
            className={
              agent
                ? 'h-14 rounded-xl border-white/15 bg-[#091321] text-center font-mono text-xl tracking-[0.5em] text-white focus-visible:border-teal-300 focus-visible:ring-teal-300/30'
                : undefined
            }
            disabled={busy}
            required
          />
          {agent && method === 'phone' && deliveryMessage && (
            <p
              role="status"
              className={
                delivery === 'failed'
                  ? 'text-sm text-rose-300'
                  : 'text-sm text-slate-300'
              }
            >
              {deliveryMessage}
            </p>
          )}
        </div>
      )}
      {error && (
        <p
          className={
            agent ? 'text-sm text-rose-300' : 'text-sm text-destructive'
          }
          role="alert"
        >
          {error}
        </p>
      )}
      <Button
        type="submit"
        className={
          agent
            ? 'h-12 w-full rounded-xl bg-teal-300 font-semibold text-[#081924] hover:bg-teal-200 focus-visible:ring-teal-300/60'
            : 'w-full'
        }
        disabled={busy}
      >
        {agent && <KeyRound aria-hidden className="size-4" />}
        {agent && busy
          ? t('Please wait…')
          : method !== 'password' && !tokenId
            ? t('Send code')
            : t('Sign in')}
      </Button>
      {agent && tokenId && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-sm">
          <button
            type="button"
            disabled={busy}
            onClick={() => changeMethod(method)}
            className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white focus-visible:outline-2 focus-visible:outline-teal-300"
          >
            <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
            {t('Change contact')}
          </button>
          <button
            type="button"
            disabled={busy || (method === 'phone' && delivery === 'pending')}
            onClick={() => void submit(true)}
            className="font-medium text-teal-200 hover:text-teal-100 focus-visible:outline-2 focus-visible:outline-teal-300 disabled:opacity-45"
          >
            {t('Send another code')}
          </button>
        </div>
      )}
    </form>
  )

  return agent ? (
    <AgentSignInFrame>{form}</AgentSignInFrame>
  ) : (
    <main className="grid min-h-screen place-items-center bg-background p-4 text-foreground">
      {form}
    </main>
  )
}
