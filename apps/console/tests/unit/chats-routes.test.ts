import { expect, test } from 'bun:test'
import { isSelfHostedAllowedPath } from '@/lib/self-hosted-route-access'

test('only the project API configuration page is available in the Console', () => {
  expect(isSelfHostedAllowedPath('/projects/demo/chats')).toBe(true)
  expect(isSelfHostedAllowedPath('/chat/demo')).toBe(false)
  expect(isSelfHostedAllowedPath('/chat/console')).toBe(false)
  expect(isSelfHostedAllowedPath('/support/demo')).toBe(true)
})
