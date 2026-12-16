import { expect, test } from 'bun:test'
import {
  isDocumentsDbEnabled,
  setBackendDocumentsDbAvailability,
} from '@/lib/console-profiles'
import { getProjectApiExplorerAllowedServices } from '@/lib/api-explorer/services'

test('self-hosted DocumentsDB follows the advertised server capability', () => {
  setBackendDocumentsDbAvailability(undefined)
  try {
    expect(isDocumentsDbEnabled('self-hosted')).toBe(false)
    expect(isDocumentsDbEnabled('cloud')).toBe(true)
    // The API explorer and database routes both use the same capability.
    const initial = isDocumentsDbEnabled()
    expect(getProjectApiExplorerAllowedServices().includes('documentsDB')).toBe(
      initial,
    )
    setBackendDocumentsDbAvailability('enabled')
    expect(isDocumentsDbEnabled('self-hosted')).toBe(true)
    expect(getProjectApiExplorerAllowedServices()).toContain('documentsDB')
    setBackendDocumentsDbAvailability('disabled')
    expect(isDocumentsDbEnabled('self-hosted')).toBe(false)
  } finally {
    setBackendDocumentsDbAvailability(undefined)
  }
})
