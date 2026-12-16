import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { sdk } from '@/lib/appwrite/sdk'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'

type Limits = {
  perNumber: number
  perIp: number
  custom: boolean
  maxPerNumber: number
  maxPerIp: number
}

export function PhoneOtpRateLimitsCard({ projectId }: { projectId: string }) {
  const t = useT()
  const queryClient = useQueryClient()
  const [numberDraft, setNumberDraft] = useState<string | null>(null)
  const [ipDraft, setIpDraft] = useState<string | null>(null)
  const queryKey = ['project', projectId, 'phone-otp-rate-limit']
  const client = sdk.forProject(projectId).project.client
  const url = new URL(
    client.config.endpoint + '/project/auth/phone-otp-rate-limit',
  )
  const { data, isPending, isError } = useQuery<Limits>({
    queryKey,
    queryFn: () => client.call('get', url),
  })

  const numberValue = numberDraft ?? String(data?.perNumber ?? '')
  const ipValue = ipDraft ?? String(data?.perIp ?? '')
  const perNumber = Number(numberValue)
  const perIp = Number(ipValue)
  const canSave =
    data !== undefined &&
    Number.isInteger(perNumber) &&
    perNumber >= 1 &&
    perNumber <= data.maxPerNumber &&
    Number.isInteger(perIp) &&
    perIp >= 1 &&
    perIp <= data.maxPerIp &&
    (perNumber !== data.perNumber || perIp !== data.perIp)

  const update = useMutation({
    mutationFn: (
      values: { perNumber: number; perIp: number } | { reset: true },
    ): Promise<Limits> =>
      client.call('patch', url, { 'content-type': 'application/json' }, values),
    onSuccess: (limits) => {
      queryClient.setQueryData(queryKey, limits)
      setNumberDraft(null)
      setIpDraft(null)
      toast.success(t('Phone code request limits saved'))
    },
    onError: (error) =>
      toast.error(
        getErrorMessage(error, t('Could not save phone code request limits.')),
      ),
  })

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card/50">
      <header className="space-y-1 border-b border-border px-6 py-4">
        <h3 className="text-[15px] font-semibold">
          {t('Phone code request limits')}
        </h3>
        <p className="text-[13px] text-muted-foreground">
          {t('Set hourly limits for sign-in code requests by SMS or WhatsApp.')}
        </p>
      </header>
      {isPending && (
        <p role="status" className="px-6 py-4 text-sm text-muted-foreground">
          {t('Loading…')}
        </p>
      )}
      {isError && (
        <p role="alert" className="px-6 py-4 text-sm text-destructive">
          {t('Could not load phone code request limits.')}
        </p>
      )}
      {data && (
        <form
          className="space-y-4 px-6 py-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (canSave && !update.isPending)
              update.mutate({ perNumber, perIp })
          }}
        >
          <div className="grid max-w-lg gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="otp-limit-number">
                {t('Requests per phone number')}
              </Label>
              <Input
                id="otp-limit-number"
                type="number"
                min={1}
                max={data.maxPerNumber}
                step={1}
                value={numberValue}
                onChange={(event) => setNumberDraft(event.target.value)}
                disabled={update.isPending}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="otp-limit-ip">
                {t('Requests per IP address')}
              </Label>
              <Input
                id="otp-limit-ip"
                type="number"
                min={1}
                max={data.maxPerIp}
                step={1}
                value={ipValue}
                onChange={(event) => setIpDraft(event.target.value)}
                disabled={update.isPending}
                required
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              type="submit"
              disabled={!canSave || update.isPending}
            >
              {t('Save changes')}
            </Button>
            {data.custom && (
              <Button
                size="sm"
                type="button"
                variant="outline"
                disabled={update.isPending}
                onClick={() => update.mutate({ reset: true })}
              >
                {t('Reset to default')}
              </Button>
            )}
          </div>
        </form>
      )}
    </section>
  )
}
