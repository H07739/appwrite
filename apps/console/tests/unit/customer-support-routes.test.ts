import { expect, test } from 'bun:test'
import {
  isCustomerSupportPath,
  isSelfHostedAllowedPath,
} from '@/lib/self-hosted-route-access'

test('the self-hosted customer support page is available outside Console sign-in', () => {
  for (const path of ['/support/project-123', '/support/project-123/']) {
    expect(isCustomerSupportPath(path)).toBe(true)
    expect(isSelfHostedAllowedPath(path)).toBe(true)
  }
  for (const path of [
    '/support',
    '/support/project-123/settings',
    '/projects/project-123/support',
  ]) {
    expect(isCustomerSupportPath(path)).toBe(false)
  }
})
