import { queryOptions } from '@tanstack/react-query'
import { sdk } from '@/lib/appwrite/sdk'

export type MessagingChannel = 'email' | 'sms'
type ProviderDefaults = Record<MessagingChannel, string>

export function providerDefaultsQueryOptions(projectId: string) {
  return queryOptions({
    queryKey: ['messaging', 'provider-defaults', projectId],
    queryFn: (): Promise<ProviderDefaults> => {
      const client = sdk.forProject(projectId).messaging.client
      const url = new URL(
        client.config.endpoint + '/messaging/provider-defaults',
      )
      return client.call('get', url)
    },
  })
}
