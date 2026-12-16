import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Client } from '@appwrite.io/console'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useT } from '@/lib/i18n/translate'
import { supportApi, type SupportCenter } from './api'

type Agent = {
  id: string
  name: string
  email: string
  phone: string
  centerId: string
  enabled: boolean
}

export function SupportAgents({
  client,
  projectId,
  identity,
  centers,
}: {
  client: Client
  projectId: string
  identity: string
  centers: SupportCenter[]
}) {
  const t = useT()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [centerId, setCenterId] = useState('')
  const queryKey = ['support-agents', projectId, identity]
  const selectedCenter = centerId || centers[0]?.id || ''

  const roster = useQuery({
    queryKey,
    queryFn: () => supportApi<{ agents: Agent[] }>(client, 'get', '/agents'),
    enabled: open,
    retry: false,
  })
  const create = useMutation({
    mutationFn: () =>
      supportApi<Agent>(client, 'post', '/agents', {
        name: name.trim(),
        centerId: selectedCenter,
        ...(email.trim() && { email: email.trim() }),
        ...(phone.trim() && { phone: phone.trim() }),
      }),
    onSuccess: async () => {
      setName('')
      setEmail('')
      setPhone('')
      setCenterId('')
      setFormOpen(false)
      await queryClient.invalidateQueries({ queryKey })
    },
  })
  const change = useMutation({
    mutationFn: (agent: Agent) =>
      supportApi<Agent>(
        client,
        'patch',
        '/agents/' + encodeURIComponent(agent.id),
        { enabled: !agent.enabled },
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  })
  const error = create.error ?? change.error ?? roster.error

  return (
    <details
      className="rounded-xl border border-border bg-card"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer px-4 py-3 font-medium">
        {t('Call center accounts')}
      </summary>
      <div className="space-y-4 border-t border-border p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {t(
              'Agents can only view and handle conversations in their assigned support center.',
            )}
          </p>
          <Button
            size="sm"
            disabled={centers.length === 0}
            onClick={() => setFormOpen(!formOpen)}
          >
            {t('Add agent')}
          </Button>
        </div>
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error.message}
          </p>
        )}
        {formOpen && (
          <form
            className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault()
              if (
                !create.isPending &&
                selectedCenter &&
                name.trim() &&
                (email.trim() || phone.trim())
              )
                create.mutate()
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="support-agent-name">{t('Agent name')}</Label>
              <Input
                id="support-agent-name"
                dir="auto"
                required
                maxLength={128}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="support-agent-center">
                {t('Support center')}
              </Label>
              <select
                id="support-agent-center"
                className="w-full rounded-md border border-border bg-background p-2 text-sm"
                value={selectedCenter}
                onChange={(event) => setCenterId(event.target.value)}
              >
                {centers.map((center) => (
                  <option key={center.id} value={center.id}>
                    {center.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="support-agent-email">{t('Email')}</Label>
              <Input
                id="support-agent-email"
                type="email"
                dir="ltr"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="support-agent-phone">{t('Phone number')}</Label>
              <Input
                id="support-agent-phone"
                type="tel"
                dir="ltr"
                pattern="[+][1-9][0-9]{6,14}"
                placeholder="+9647700000000"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              <Button
                type="submit"
                disabled={
                  create.isPending ||
                  !name.trim() ||
                  (!email.trim() && !phone.trim())
                }
              >
                {t('Create agent account')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
              >
                {t('Cancel')}
              </Button>
            </div>
          </form>
        )}
        {open && roster.isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            {t('Loading…')}
          </p>
        )}
        {roster.data?.agents.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {t('No agent accounts yet.')}
          </p>
        )}
        {roster.data?.agents.map((agent) => (
          <div
            key={agent.id}
            className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3"
          >
            <div className="min-w-0 space-y-1">
              <p className="break-words text-sm font-medium">
                {agent.name} ·{' '}
                {centers.find((center) => center.id === agent.centerId)?.name}
              </p>
              <p
                className="break-words text-xs text-muted-foreground"
                dir="ltr"
              >
                {[agent.email, agent.phone].filter(Boolean).join(' · ')}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={change.isPending}
              onClick={() => change.mutate(agent)}
            >
              {agent.enabled ? t('Disable agent') : t('Enable agent')}
            </Button>
          </div>
        ))}
      </div>
    </details>
  )
}
