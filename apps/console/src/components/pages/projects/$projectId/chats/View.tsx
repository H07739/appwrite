import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  Check,
  Copy,
  ExternalLink,
  MessagesSquare,
  Settings2,
} from 'lucide-react'
import { useAuth } from '@/components/global/auth/RequireAuth'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { sdk } from '@/lib/appwrite/sdk'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import { copyToClipboard } from '@/lib/utils/context-menu'
import { chatApi, type ChatSettings } from './api'
import { Messenger } from './Messenger'

export function View({ projectId }: { projectId: string }) {
  const t = useT()
  const { account } = useAuth()
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const api = useMemo(
    () => chatApi(sdk.forProject(projectId).project.client),
    [projectId],
  )
  const settings = useQuery({
    queryKey: ['chats-settings', projectId, account?.$id],
    queryFn: () => api.settings(),
    enabled: Boolean(account),
    retry: false,
    gcTime: 0,
  })
  const save = useMutation({
    mutationFn: (values: ChatSettings) => api.configure(values),
    onSettled: async () => {
      await settings.refetch()
    },
  })
  const data = settings.data
  const url =
    typeof window === 'undefined'
      ? ''
      : window.location.origin + '/chat/' + encodeURIComponent(projectId)
  return (
    <section
      className="mx-auto flex h-full min-h-0 w-full max-w-[96rem] flex-col gap-3 p-2 sm:p-5"
      aria-label={t('Chats')}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessagesSquare aria-hidden className="size-5" />
          <h1 className="text-lg font-semibold">{t('Team chats')}</h1>
        </div>
        <Button
          variant="outline"
          size="sm"
          type="button"
          disabled={!data}
          onClick={() => {
            save.reset()
            setCopied(false)
            setOpen(true)
          }}
        >
          <Settings2 className="size-4" aria-hidden />
          {t('User chat settings')}
        </Button>
      </header>
      {settings.isPending ? (
        <p role="status">{t('Loading…')}</p>
      ) : settings.error ? (
        <div role="alert">
          <p className="mb-2 text-sm text-destructive">
            {getErrorMessage(settings.error)}
          </p>
          <Button variant="outline" onClick={() => void settings.refetch()}>
            {t('Retry')}
          </Button>
        </div>
      ) : (
        account &&
        data && (
          <div className="min-h-[26rem] flex-1">
            <Messenger
              key={account.$id}
              me={{ id: account.$id, name: account.name || account.$id }}
              api={api}
              contacts={data.contacts}
            />
          </div>
        )
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('User chat settings')}</DialogTitle>
            <DialogDescription>
              {t(
                'Your team chats stay separate. Users sign in with their project accounts. Only members can read a conversation.',
              )}
            </DialogDescription>
          </DialogHeader>
          {data && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
                <span className="text-sm font-medium">
                  {data.enabled
                    ? t('User chats enabled')
                    : t('User chats paused')}
                </span>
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
                  {data.enabled
                    ? t('Pause user chats')
                    : t('Enable user chats')}
                </Button>
              </div>
              <p className="text-sm text-muted-foreground">
                {t(
                  'Pausing blocks new user requests and keeps existing messages. It does not affect team chats.',
                )}
              </p>
              {save.error && (
                <p role="alert" className="text-sm text-destructive">
                  {getErrorMessage(save.error)}
                </p>
              )}
              <label className="grid min-w-0 gap-2 text-sm">
                {t('User chat link')}
                <Input
                  readOnly
                  dir="ltr"
                  value={url}
                  onFocus={(event) => event.target.select()}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!data.enabled}
                  onClick={async () =>
                    setCopied(
                      await copyToClipboard(t('Copy link'), url, {
                        showToast: false,
                      }),
                    )
                  }
                >
                  {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                  {copied ? t('Link copied') : t('Copy link')}
                </Button>
                {data.enabled && (
                  <Button asChild>
                    <a href={url} target="_blank" rel="noopener noreferrer">
                      <ExternalLink aria-hidden />
                      {t('Open user chats')}
                    </a>
                  </Button>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}
