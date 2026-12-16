import { expect, test } from 'bun:test'
import {
  isPublicSupportPath,
  isSelfHostedAllowedPath,
} from '@/lib/self-hosted-route-access'

test('the self-hosted customer support page is available outside Console sign-in', () => {
  for (const path of [
    '/support/project-123',
    '/support/project-123/',
    '/support-agent/project-123',
    '/support-agent/project-123/',
  ]) {
    expect(isPublicSupportPath(path)).toBe(true)
    expect(isSelfHostedAllowedPath(path)).toBe(true)
  }
  for (const path of [
    '/support',
    '/support/project-123/settings',
    '/projects/project-123/support',
  ]) {
    expect(isPublicSupportPath(path)).toBe(false)
  }
})
