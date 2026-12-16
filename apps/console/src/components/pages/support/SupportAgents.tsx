import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Client } from '@appwrite.io/console'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useT } from '@/lib/i18n/translate'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { supportApi } from './api'
import { normalizeSupportPhone } from './otp-input'

type Agent = {
  id: string
  name: string
  email: string
  phone: string
  enabled: boolean
}

export function SupportAgents({
  client,
  projectId,
  identity,
}: {
  client: Client
  projectId: string
  identity: string
}) {
  const t = useT()
  const queryClient = useQueryClient()
  const [formOpen, setFormOpen] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [agentToDelete, setAgentToDelete] = useState<Agent | null>(null)
  const queryKey = ['support-agents', projectId, identity]

  const roster = useQuery({
    queryKey,
    queryFn: () => supportApi<{ agents: Agent[] }>(client, 'get', '/agents'),
    retry: false,
  })
  const create = useMutation({
    mutationFn: () =>
      supportApi<Agent>(client, 'post', '/agents', {
        name: name.trim(),
        ...(email.trim() && { email: email.trim() }),
        ...(phone.trim() && { phone: normalizeSupportPhone(phone) }),
      }),
    onSuccess: async () => {
      setName('')
      setEmail('')
      setPhone('')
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
  const remove = useMutation({
    mutationFn: (agent: Agent) =>
      supportApi<void>(
        client,
        'delete',
        '/agents/' + encodeURIComponent(agent.id),
      ),
    onSuccess: async () => {
      setAgentToDelete(null)
      await queryClient.invalidateQueries({ queryKey })
    },
  })
  const error = create.error ?? change.error ?? roster.error

  return (
    <section className="rounded-xl border border-border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <h2 className="font-medium">{t('Call center accounts')}</h2>
        <Button size="sm" onClick={() => setFormOpen(!formOpen)}>
          {t('Add agent')}
        </Button>
      </header>
      <div className="space-y-4 border-t border-border p-4">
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
        {roster.isPending && (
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
              <p className="break-words text-sm font-medium">{agent.name}</p>
              <p
                className="break-words text-xs text-muted-foreground"
                dir="ltr"
              >
                {[agent.email, agent.phone].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={change.isPending || remove.isPending}
                onClick={() => change.mutate(agent)}
              >
                {agent.enabled ? t('Disable agent') : t('Enable agent')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-destructive"
                disabled={change.isPending || remove.isPending}
                onClick={() => {
                  remove.reset()
                  setAgentToDelete(agent)
                }}
              >
                {t('Delete call center employee')}
              </Button>
            </div>
          </div>
        ))}
      </div>
      <AlertDialog
        open={agentToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setAgentToDelete(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('Delete call center employee?')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'This removes the sign-in account and returns its conversations to the shared queue.',
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="break-words text-sm font-medium">
            {agentToDelete?.name}
          </p>
          {remove.error && (
            <p className="text-sm text-destructive" role="alert">
              {remove.error.message}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              {t('Cancel')}
            </AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={!agentToDelete || remove.isPending}
              onClick={() => {
                if (agentToDelete) remove.mutate(agentToDelete)
              }}
            >
              {t('Delete call center employee')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
