import { expect, test } from 'bun:test'
import {
  isPublicChatPath,
  isSelfHostedAllowedPath,
} from '@/lib/self-hosted-route-access'

test('only the hosted chat page accepts an independent user session', () => {
  for (const path of ['/chat/proj.one_2', '/chat/my-project/']) {
    expect(isPublicChatPath(path)).toBe(true)
    expect(isSelfHostedAllowedPath(path)).toBe(true)
  }
  for (const path of [
    '/chat',
    '/chat/console',
    '/chat/CONSOLE/',
    '/chat/private/settings',
    '/chat/../projects',
    '/projects/test/chats',
    '/chat/' + '0'.repeat(37),
  ]) {
    expect(isPublicChatPath(path)).toBe(false)
  }
})
