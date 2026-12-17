import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { Client } from '@appwrite.io/console'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import { supportApi } from './api'

type CallSettings = {
  stunUrl: string
  turnUrl: string
  hasTurnSecret: boolean
}

export function SupportCallSettings({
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
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const queryKey = ['support-call-settings', projectId, identity]
  const settings = useQuery({
    queryKey,
    queryFn: () => supportApi<CallSettings>(client, 'get', '/settings'),
    enabled: open,
    retry: false,
  })

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const fields = new FormData(form)
    setPending(true)
    setError('')
    try {
      const saved = await supportApi<CallSettings>(
        client,
        'patch',
        '/settings',
        {
          stunUrl: String(fields.get('stunUrl') ?? ''),
          turnUrl: String(fields.get('turnUrl') ?? ''),
          turnSecret: String(fields.get('turnSecret') ?? ''),
        },
      )
      form.reset()
      queryClient.setQueryData(queryKey, saved)
      await queryClient.invalidateQueries({
        queryKey: ['support-desk', projectId],
      })
      setOpen(false)
      toast.success(t('Call settings saved'))
    } catch (cause) {
      setError(getErrorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setError('')
          setOpen(true)
        }}
      >
        {t('Call settings')}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!pending) setOpen(value)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('Call settings')}</DialogTitle>
            <DialogDescription>
              {t(
                'Set the network servers used for voice and video calls in this project.',
              )}
            </DialogDescription>
          </DialogHeader>
          {settings.isPending && (
            <p role="status" className="text-sm text-muted-foreground">
              {t('Loading…')}
            </p>
          )}
          {settings.isError && (
            <div className="space-y-2">
              <p role="alert" className="text-sm text-destructive">
                {getErrorMessage(settings.error)}
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void settings.refetch()}
              >
                {t('Retry')}
              </Button>
            </div>
          )}
          {settings.data && (
            <form className="space-y-4" onSubmit={save}>
              <div className="space-y-1.5">
                <Label htmlFor="support-call-stun">{t('STUN server')}</Label>
                <Input
                  id="support-call-stun"
                  name="stunUrl"
                  dir="ltr"
                  defaultValue={settings.data.stunUrl}
                  maxLength={512}
                  disabled={pending}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="support-call-turn">{t('TURN server')}</Label>
                <Input
                  id="support-call-turn"
                  name="turnUrl"
                  dir="ltr"
                  defaultValue={settings.data.turnUrl}
                  placeholder="turns:relay.example.com:5349"
                  maxLength={512}
                  disabled={pending}
                />
                <p className="text-xs text-muted-foreground">
                  {t('Clear the server address to disable TURN.')}
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="support-call-secret">
                  {t('TURN shared secret')}
                </Label>
                <Input
                  id="support-call-secret"
                  name="turnSecret"
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  maxLength={512}
                  disabled={pending}
                />
                {settings.data.hasTurnSecret && (
                  <p className="text-xs text-muted-foreground">
                    {t(
                      'Leave the secret field empty to keep it for the current TURN server.',
                    )}
                  </p>
                )}
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => setOpen(false)}
                >
                  {t('Cancel')}
                </Button>
                <Button type="submit" disabled={pending}>
                  {t('Save')}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
