import { useEffect, useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { sdk } from '@/lib/appwrite/sdk'
import { useT } from '@/lib/i18n/translate'
import {
  getWhatsAppWebPairing,
  whatsappWebProviderRequest,
} from '@/lib/messaging/whatsapp-web'
import { getErrorMessage } from '@/lib/utils/error-formatting'

export function WhatsAppWebPairingPanel({
  projectId,
  providerId,
  enabled,
}: {
  projectId: string
  providerId: string
  enabled?: boolean
}) {
  const t = useT()
  const queryClient = useQueryClient()
  const pairing = useQuery({
    queryKey: ['whatsapp-web-pairing', projectId, providerId],
    queryFn: () =>
      getWhatsAppWebPairing(sdk.forProject(projectId).client, providerId),
    gcTime: 0,
    retry: false,
    refetchInterval: (query) => {
      const status = query.state.data?.status
      return status === 'qr' || status === 'waiting' ? 3_000 : false
    },
  })
  const status = pairing.data?.status
  const enable = useMutation({
    mutationFn: () =>
      whatsappWebProviderRequest(
        sdk.forProject(projectId).client,
        'patch',
        providerId,
        {
          enabled: true,
        },
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['providers', 'project', projectId],
        }),
        queryClient.invalidateQueries({
          queryKey: ['provider', 'project', projectId, providerId],
        }),
      ]),
  })

  const activationStarted = useRef(false)
  const { mutate: activate } = enable
  useEffect(() => {
    if (
      status === 'linked' &&
      enabled === false &&
      !activationStarted.current
    ) {
      activationStarted.current = true
      activate()
    }
  }, [status, enabled, activate])

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pairing.isFetching}
        onClick={() => void pairing.refetch()}
      >
        {t('Check WhatsApp connection')}
      </Button>
      {pairing.isPending && (
        <p role="status" className="text-sm">
          {t('Waiting for a WhatsApp linking code. Check again in a moment.')}
        </p>
      )}
      {pairing.data?.status === 'qr' && (
        <>
          <p className="text-sm text-muted-foreground">
            {t(
              'In WhatsApp, open Linked devices and choose Link a device. Scan this code with your phone.',
            )}
          </p>
          {pairing.data.engine === 'waha' && (
            <p className="text-sm font-medium">{t('Link your number with WAHA')}</p>
          )}
          <img
            src={`data:image/png;base64,${pairing.data.qr}`}
            width={264}
            height={264}
            className="rounded-md bg-white p-2"
            alt={t('WhatsApp linking QR code')}
          />
        </>
      )}
      {status === 'linked' && (
        <p role="status" className="text-sm">
          {pairing.data?.engine === 'waha' ? t('WhatsApp is linked through WAHA.') : t('WhatsApp is linked.')}
        </p>
      )}
      {status === 'linked' && (enabled || enable.isSuccess) && (
        <p role="status" className="text-sm">
          {t('Enabled')}
        </p>
      )}
      {enable.isError && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">
            {getErrorMessage(enable.error) ||
              t('Failed to update provider status')}
          </p>
          <Button type="button" variant="outline" onClick={() => activate()}>
            {t('Retry')}
          </Button>
        </div>
      )}
      {status === 'waiting' && (
        <p role="status" className="text-sm">
          {t('Waiting for a WhatsApp linking code. Check again in a moment.')}
        </p>
      )}
      {(pairing.isError || status === 'unavailable') && (
        <p role="status" className="text-sm text-destructive">
          {t('WhatsApp Web is unavailable. Check the bridge connection.')}
        </p>
      )}
    </div>
  )
}
