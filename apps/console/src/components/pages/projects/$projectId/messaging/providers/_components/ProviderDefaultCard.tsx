import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { sdk } from '@/lib/appwrite/sdk'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'

import {
  providerDefaultsQueryOptions,
  type MessagingChannel,
} from '@/lib/messaging/provider-defaults'

type ProviderDefaults = Record<MessagingChannel, string>

export function ProviderDefaultCard({
  projectId,
  providerId,
  channel,
  enabled,
  canEdit,
}: {
  projectId: string
  providerId: string
  channel: MessagingChannel
  enabled: boolean
  canEdit: boolean
}) {
  const t = useT()
  const queryClient = useQueryClient()
  const client = sdk.forProject(projectId).messaging.client
  const url = new URL(client.config.endpoint + '/messaging/provider-defaults')
  const query = providerDefaultsQueryOptions(projectId)
  const { data, isError } = useQuery(query)
  const update = useMutation({
    mutationFn: (id: string): Promise<ProviderDefaults> =>
      client.call(
        'patch',
        url,
        { 'content-type': 'application/json' },
        {
          type: channel,
          providerId: id,
        },
      ),
    onSuccess: (defaults) => {
      queryClient.setQueryData(query.queryKey, defaults)
      toast.success(t('Default provider updated'))
    },
    onError: (error) =>
      toast.error(
        getErrorMessage(error, t('Failed to update default provider')),
      ),
  })

  const selectedId = data?.[channel]
  const isDefault = selectedId === providerId

  return (
    <section className="rounded-xl border border-border bg-card/50 px-6 py-4">
      <h3 className="text-[15px] font-semibold text-foreground">
        {t('Default sending provider')}
      </h3>
      <p className="mt-2 text-[13px] text-muted-foreground">
        {t(
          'Used for sign-in codes and messages without a provider assigned to the recipient.',
        )}
      </p>
      {isError && (
        <p className="mt-2 text-[13px] text-destructive">
          {t('Could not load the default provider.')}
        </p>
      )}
      {data && (
        <div className="mt-4 space-y-3">
          <p className="text-sm" role="status">
            {isDefault
              ? t('This is the default provider.')
              : selectedId
                ? t('Another provider is the default.')
                : t('No default provider selected.')}
          </p>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={isDefault ? 'outline' : 'default'}
                disabled={!enabled || update.isPending}
                onClick={() => update.mutate(providerId)}
              >
                {isDefault
                  ? t('Refresh credentials for Auth')
                  : t('Set as default')}
              </Button>
              {selectedId && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={update.isPending}
                  onClick={() => update.mutate('')}
                >
                  {t('Clear default')}
                </Button>
              )}
            </div>
          )}
          {!enabled && canEdit && (
            <p className="text-[13px] text-muted-foreground">
              {t('Enable this provider before making it the default.')}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
