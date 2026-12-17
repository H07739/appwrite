import type { Client, Models } from '@appwrite.io/console'

export function whatsappWebProviderRequest(
  client: Client,
  method: 'post' | 'patch',
  providerId: string,
  payload: {
    providerId?: string
    name?: string
    enabled?: boolean
    authToken?: string
  },
): Promise<Models.Provider> {
  const url = new URL(
    client.config.endpoint + '/messaging/providers/whatsapp-web',
  )
  if (providerId) url.pathname += '/' + encodeURIComponent(providerId)
  return client.call(
    method,
    url,
    { 'content-type': 'application/json' },
    payload,
  )
}

export type WhatsAppWebPairing = (
  | { status: 'qr'; qr: string }
  | { status: 'linked' | 'waiting' | 'unavailable' }
) & { engine?: 'waha' }

export function getWhatsAppWebPairing(
  client: Client,
  providerId: string,
): Promise<WhatsAppWebPairing> {
  const path =
    '/messaging/providers/whatsapp-web/' + encodeURIComponent(providerId)
  const url = new URL(client.config.endpoint + path + '/pairing')
  return client.call('get', url)
}
