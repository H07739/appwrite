import { expect, test } from 'bun:test'
import { buildCurlCommand } from '@/lib/api-explorer/build-curl-command'
import { CALL_CENTER_OVERVIEW_OPERATION_ID } from '@/lib/api-explorer/call-center-spec'
import { loadParsedApiSpec } from '@/lib/api-explorer/load-spec'
import {
  filterAllowedServices,
  groupServicesByProduct,
} from '@/lib/api-explorer/services'

test('the Playground exposes the support workflow and live routes', async () => {
  const parsed = await loadParsedApiSpec('server')
  const services = filterAllowedServices(parsed.services)
  const support = groupServicesByProduct(services)
    .find(({ id }) => id === 'messaging')
    ?.services.find(({ id }) => id === 'support')
  const overview = support?.methods.find(
    ({ id }) => id === CALL_CENTER_OVERVIEW_OPERATION_ID,
  )
  expect(overview?.path).toBe('/support')
  expect(overview?.description).toContain('/account/tokens/email')
  expect(overview?.description).toContain('/account/tokens/phone')
  expect(overview?.description).toContain('"supportAgent":true')
  expect(overview?.description).toContain('/account/sessions/token')
  expect(overview?.description).toContain('employee: true')

  const call = support?.methods.find(({ id }) => id === 'updateSupportCall')
  expect(call?.path).toBe('/support/conversations/{conversationId}/call')
  expect(call?.httpMethod.toLowerCase()).toBe('patch')
  expect(
    call?.requestBody?.content?.['application/json']?.schema?.properties
      ?.operation?.enum,
  ).toEqual(['invite', 'answer', 'end'])
  const remove = support?.methods.find(({ id }) => id === 'deleteSupportAgent')
  expect(remove?.rawResponses).toHaveProperty('204')
  const settings = support?.methods.find(
    ({ id }) => id === 'updateSupportCallSettings',
  )
  expect(settings?.path).toBe('/support/settings')
  expect(settings?.xAppwrite?.documentationOnly).toBe(true)
})

test('support cURL examples match the route authentication', async () => {
  const parsed = await loadParsedApiSpec('server')
  const support = parsed.services.find(({ id }) => id === 'support')
  const createAgent = support?.methods.find(
    ({ id }) => id === 'createSupportAgent',
  )
  const updateCall = support?.methods.find(
    ({ id }) => id === 'updateSupportCall',
  )
  const otp = support?.methods.find(
    ({ id }) => id === 'getSupportPhoneOtpDelivery',
  )
  if (!createAgent || !updateCall || !otp)
    throw new Error('Missing support routes')

  const input = {
    config: {
      endpoint: 'https://example.com/v1',
      projectId: 'example',
      apiKey: 'ignored',
    },
    pathParams: { conversationId: 'conv-1', tokenId: 'otp-1' },
    queryParams: {},
  }
  const adminCurl = buildCurlCommand({ ...input, method: createAgent })
  expect(adminCurl).toContain('X-Appwrite-Mode: admin')
  expect(adminCurl).toContain('--cookie "$APPWRITE_CONSOLE_COOKIE"')
  expect(adminCurl).not.toContain('X-Appwrite-Key')
  const sessionCurl = buildCurlCommand({
    ...input,
    method: updateCall,
    body: '{"operation":"end","callId":"call-1"}',
  })
  expect(sessionCurl).toContain('/support/conversations/conv-1/call')
  expect(sessionCurl).toContain('--cookie "$APPWRITE_PROJECT_COOKIE"')
  expect(sessionCurl).not.toContain('X-Appwrite-Mode')
  const otpCurl = buildCurlCommand({ ...input, method: otp })
  expect(otpCurl).toContain('/support/phone-otp/otp-1/delivery')
  expect(otpCurl).not.toContain('--cookie')
  expect(otpCurl).not.toContain('X-Appwrite-Key')
})
