import { expect, test } from 'bun:test'
import { feedbackWidget } from '@/components/pages/projects/$projectId/project-feedback/feedback-widget'
import { loadParsedApiSpec } from '@/lib/api-explorer/load-spec'
import { filterAllowedServices } from '@/lib/api-explorer/services'

test('feedback embed uses the selected project session without exposing a key', () => {
  const widget = feedbackWidget(
    'https://example.com/v1/',
    '</script><script>alert(1)</script>',
    'ar',
  )
  expect(widget).toContain('https://example.com/v1/project-feedback')
  expect(widget).toContain('dir="rtl"')
  expect(widget.match(/<\/script>/g)).toHaveLength(1)
  expect(widget).toContain("credentials: 'include'")
  expect(widget).not.toContain('X-Appwrite-Key')
  expect(widget.match(/type="radio"/g)).toHaveLength(5)
  const preview = feedbackWidget('https://example.com/v1', 'p', 'en', true)
  expect(preview).toContain('dir="ltr"')
  expect(preview).not.toContain('<script')
  expect(preview).not.toContain('https:')
})

test('Playground shows one customer operation and four admin operations', async () => {
  const server = await loadParsedApiSpec('server')
  const inbox = filterAllowedServices(server.services).find(
    ({ id }) => id === 'project-feedback',
  )
  expect(inbox?.methods).toHaveLength(5)
  expect(
    inbox?.methods.filter((method) => method.xAppwrite?.auth?.Admin),
  ).toHaveLength(4)
  const client = await loadParsedApiSpec('client')
  const service = client.services.find(({ id }) => id === 'project-feedback')
  expect(service?.methods.map(({ id }) => id)).toEqual([
    'submitProjectFeedback',
  ])
  expect(service?.methods[0].xAppwrite?.auth).toEqual({ ProjectSession: [] })
})
