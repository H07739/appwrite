import { expect, test } from 'bun:test'
import {
  fileManifestCsv,
  manifestBytes,
  manifestRows,
  type FileManifestEntry,
} from '@/components/pages/projects/$projectId/storage/_components/file-manifest'

const file = (
  overrides: Partial<FileManifestEntry> = {},
): FileManifestEntry => ({
  $id: 'report',
  bucketId: 'bucket1',
  name: 'Quarterly report.pdf',
  key: 'reports/Quarterly report.pdf',
  mimeType: 'application/pdf',
  sizeOriginal: 1000,
  $createdAt: '2026-12-19T00:00:00.000Z',
  $updatedAt: '2026-12-19T01:00:00.000Z',
  chunksTotal: 1,
  chunksUploaded: 1,
  ...overrides,
})

test('manifest selection is restricted to complete visible files in the current bucket', () => {
  const current = file()
  const pending = file({ $id: 'pending', chunksTotal: 2 })
  const otherBucket = file({ $id: 'other', bucketId: 'bucket2' })
  const otherVisible = file({ $id: 'visible2', sizeOriginal: 2500 })
  const rows = [current, pending, otherBucket, otherVisible]
  const all = manifestRows(rows, 'bucket1')
  expect(all.map((entry) => entry.$id)).toEqual(['report', 'visible2'])
  expect(manifestBytes(all)).toBe(3500n)
  expect(
    manifestRows(
      rows,
      'bucket1',
      new Set(['report', 'pending', 'other', 'previous-page']),
    ),
  ).toEqual([current])
  expect(manifestRows(rows, 'bucket1', new Set())).toEqual([])
})

test('CSV keeps UTF-8 and quotes metadata while neutralizing spreadsheet formulas', () => {
  const doc = {
    ...file({
      $id: '=1+1',
      name: ' \u200B＠SUM(1)',
      key: 'مجلد/a,"b"\nc.pdf',
      mimeType: '\ttext/plain',
    }),
    $permissions: ['read("any")'],
    signature: 'SIGNATURE_MUST_NOT_LEAK',
    url: 'https://example.test/public-link',
  }
  const result = fileManifestCsv([doc])
  expect(result.startsWith('\uFEFF')).toBe(true)
  expect(result).toContain(
    'bucketId,fileId,name,path,mimeType,sizeBytes,createdAt,updatedAt\r\n',
  )
  expect(result).toContain(
    'bucket1,\'=1+1,\' \u200B＠SUM(1),"مجلد/a,""b""\nc.pdf",\'\ttext/plain,1000,',
  )
  expect(result).not.toContain('read(')
  expect(result).not.toContain(doc.signature)
  expect(result).not.toContain(doc.url)
})
