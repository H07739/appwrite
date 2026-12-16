import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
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
import {
  organizationDnsConnectionQueryOptions,
  updateOrganizationDnsConnection,
} from '@/lib/react-query/hooks/organization-domain'
import { getErrorMessage } from '@/lib/utils/error-formatting'

export function ConnectSpaceship({
  orgId,
  domain,
}: {
  orgId: string
  domain: string
}) {
  const t = useT()
  const queryClient = useQueryClient()
  const connection = useQuery(
    organizationDnsConnectionQueryOptions(orgId, domain),
  )
  const [dialog, setDialog] = useState<'connect' | 'disconnect'>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const state = connection.data

  async function submit(
    data: Parameters<typeof updateOrganizationDnsConnection>[1],
    form?: HTMLFormElement,
  ) {
    setPending(true)
    setError(undefined)
    try {
      await updateOrganizationDnsConnection(orgId, data)
      form?.reset()
      setDialog(undefined)
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['organization-dns-connection', orgId],
        }),
        queryClient.invalidateQueries({
          queryKey: ['organization-dns', orgId],
        }),
      ])
    } catch (error) {
      setError(getErrorMessage(error))
    } finally {
      setPending(false)
    }
  }

  if (!state || state.zone !== domain) return null
  if (state.managedByServer) {
    return (
      <span className="text-sm text-muted-foreground">
        {t('Connected through server settings')}
      </span>
    )
  }

  const openDialog = (operation: 'connect' | 'disconnect') => {
    setError(undefined)
    setDialog(operation)
  }
  const title = state.connected
    ? t('Update Spaceship credentials')
    : t('Connect Spaceship')

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {state.canConfigure ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => openDialog('connect')}
          >
            {title}
          </Button>
        ) : (
          <span className="text-sm text-muted-foreground">
            {t(
              'A secure server encryption key is required to connect Spaceship.',
            )}
          </span>
        )}
        {state.hasStoredConnection && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => openDialog('disconnect')}
          >
            {t('Disconnect')}
          </Button>
        )}
      </div>
      <Dialog
        open={!!dialog}
        onOpenChange={(open) => {
          if (!open && !pending) setDialog(undefined)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog === 'disconnect' ? t('Disconnect Spaceship') : title}
            </DialogTitle>
            <DialogDescription>
              <bdi>{domain}</bdi>
            </DialogDescription>
          </DialogHeader>
          {dialog === 'connect' ? (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault()
                if (pending) return
                const form = event.currentTarget
                const fields = new FormData(form)
                void submit(
                  {
                    operation: 'connect',
                    zone: domain,
                    key: String(fields.get('key') ?? ''),
                    secret: String(fields.get('secret') ?? ''),
                  },
                  form,
                )
              }}
            >
              <p className="text-sm text-muted-foreground">
                {t('Create a key with DNS read and write permissions.')}{' '}
                <a
                  className="underline"
                  href="https://www.spaceship.com/application/api-manager/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Spaceship API Manager
                </a>
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="spaceship-api-key">{t('API key')}</Label>
                <Input
                  id="spaceship-api-key"
                  name="key"
                  type="password"
                  dir="ltr"
                  autoComplete="off"
                  required
                  maxLength={512}
                  disabled={pending}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="spaceship-api-secret">{t('API secret')}</Label>
                <Input
                  id="spaceship-api-secret"
                  name="secret"
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  required
                  maxLength={512}
                  disabled={pending}
                />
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
                  onClick={() => setDialog(undefined)}
                >
                  {t('Cancel')}
                </Button>
                <Button type="submit" disabled={pending}>
                  {t('Save')}
                </Button>
              </DialogFooter>
            </form>
          ) : dialog === 'disconnect' ? (
            <>
              <p className="text-sm text-muted-foreground">
                {t('Disconnecting Spaceship leaves your DNS records in place.')}
              </p>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={pending}
                  onClick={() => setDialog(undefined)}
                >
                  {t('Cancel')}
                </Button>
                <Button
                  variant="destructive"
                  disabled={pending}
                  onClick={() => void submit({ operation: 'disconnect' })}
                >
                  {t('Disconnect')}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}
