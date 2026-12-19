import { expect, test } from 'bun:test'
import { siteShareLink } from '@/components/pages/projects/$projectId/sites/_components/share-link'

test('share links keep the verified host and encode paths and only selected UTM values', () => {
  expect(siteShareLink('shop.example.com')).toBe('https://shop.example.com/')
  const link = siteShareLink('shop.example.com', '/تخفيضات العيد', {
    source: '  flyer ',
    medium: '',
    campaign: 'A & B=1',
  })
  const parsed = new URL(link!)
  expect(parsed.origin).toBe('https://shop.example.com')
  expect(decodeURIComponent(parsed.pathname)).toBe('/تخفيضات العيد')
  expect([...parsed.searchParams]).toEqual([
    ['utm_source', 'flyer'],
    ['utm_campaign', 'A & B=1'],
  ])
})

test('invalid domains, owner links, path overrides and overlong QR data are rejected', () => {
  for (const domain of [
    'localhost',
    'web.localhost:8080',
    '127.0.0.1',
    '*.example.test',
    'https://site.example.test',
    'abc@example.test',
    'site.example.test?token=secret',
    '[::1]',
  ])
    expect(siteShareLink(domain)).toBeNull()
  for (const path of [
    'https://example.test',
    '//example.test',
    '/\\example.test',
    '/../private',
    '/a?token=secret',
    '/__appwrite/zero?token=secret',
    '/abc#fragment',
    '/%2f%2fexample.test',
    '/x\ny',
    '/' + 'م'.repeat(100),
  ])
    expect(siteShareLink('project.example.com', path)).toBeNull()
})
