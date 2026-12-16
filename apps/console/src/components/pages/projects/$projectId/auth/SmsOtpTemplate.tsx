import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { sdk } from '@/lib/appwrite/sdk'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'

type SmsTemplate = { locale: string; message: string; custom: boolean }

export function SmsOtpTemplate({
  projectId,
  locale,
  localeSelector,
}: {
  projectId: string
  locale: string
  localeSelector: ReactNode
}) {
  const t = useT()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<string | null>(null)
  const client = sdk.forProject(projectId).project.client
  const url = new URL(
    client.config.endpoint +
      '/project/templates/sms/' +
      encodeURIComponent(locale),
  )
  const queryKey = ['project', projectId, 'sms-otp-template', locale]
  const template = useQuery<SmsTemplate>({
    queryKey,
    queryFn: () => client.call('get', url),
  })
  const message = draft ?? template.data?.message ?? ''
  const valid = message.includes('{{otp}}')
  const update = useMutation({
    mutationFn: (value: string): Promise<SmsTemplate> =>
      client.call(
        'patch',
        url,
        { 'content-type': 'application/json' },
        { message: value },
      ),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data)
      setDraft(null)
      toast.success(t('Phone OTP template updated'))
    },
    onError: (error) =>
      toast.error(getErrorMessage(error, t('Failed to update template'))),
  })

  return (
    <section className="max-w-3xl space-y-5 rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">
            {t('SMS and WhatsApp sign-in code')}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(
              'Appwrite sends this message when a user signs in with a phone number.',
            )}
          </p>
        </div>
        {localeSelector}
      </div>
      {template.isPending && <p role="status">{t('Loading…')}</p>}
      {template.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t('Could not load the phone OTP template.')}
        </p>
      )}
      {template.data && (
        <div className="space-y-3">
          <Label htmlFor="phone-otp-template">{t('Message')}</Label>
          <Textarea
            id="phone-otp-template"
            dir="auto"
            rows={5}
            maxLength={1024}
            disabled={update.isPending}
            value={message}
            onChange={(event) => setDraft(event.target.value)}
            aria-describedby="phone-otp-variables"
          />
          <div
            id="phone-otp-variables"
            className="space-y-1 text-sm text-muted-foreground"
          >
            <p>
              <code dir="ltr">{'{{otp}}'}</code> · {t('One-time password code')}
            </p>
            <p>
              <code dir="ltr">{'{{project}}'}</code> · {t('Project name')}
            </p>
          </div>
          {!valid && (
            <p role="alert" className="text-sm text-destructive">
              {t('The message must contain the OTP placeholder.')}
            </p>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            <Button
              variant="outline"
              disabled={!template.data.custom || update.isPending}
              onClick={() => update.mutate('')}
            >
              {t('Reset to default')}
            </Button>
            <Button
              disabled={
                !valid || message === template.data.message || update.isPending
              }
              onClick={() => update.mutate(message)}
            >
              {t('Update template')}
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
