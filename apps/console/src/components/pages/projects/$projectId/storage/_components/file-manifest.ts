import type { Models } from '@appwrite.io/console'
import { toCsv } from '@/lib/analytics/export/csv'

export type FileManifestEntry = Pick<
  Models.File,
  | '$id'
  | 'bucketId'
  | 'name'
  | 'key'
  | 'mimeType'
  | 'sizeOriginal'
  | '$createdAt'
  | '$updatedAt'
  | 'chunksTotal'
  | 'chunksUploaded'
>

export function manifestRows(
  files: readonly FileManifestEntry[],
  bucketId: string,
  selectedIds?: ReadonlySet<string>,
) {
  return files.filter(
    (file) =>
      file.bucketId === bucketId &&
      (!selectedIds || selectedIds.has(file.$id)) &&
      !(file.chunksTotal > 0 && file.chunksUploaded < file.chunksTotal),
  )
}

function sizeOriginal(file: FileManifestEntry) {
  return Number.isSafeInteger(file.sizeOriginal) && file.sizeOriginal >= 0
    ? file.sizeOriginal
    : 0
}

export function manifestBytes(files: readonly FileManifestEntry[]) {
  return files.reduce((sum, file) => sum + BigInt(sizeOriginal(file)), 0n)
}

function guardSpreadsheetText(text: string) {
  // Spreadsheet formula markers can appear after whitespace and in full-width form.
  return /^[\u0000-\u001f\u007f]|^[\s\p{Cf}]*[=+\-@＝＋－＠]/u.test(text)
    ? "'" + text
    : text
}

export function fileManifestCsv(files: readonly FileManifestEntry[]) {
  return toCsv(
    [
      'bucketId',
      'fileId',
      'name',
      'path',
      'mimeType',
      'sizeBytes',
      'createdAt',
      'updatedAt',
    ],
    files.map((file) => [
      guardSpreadsheetText(file.bucketId),
      guardSpreadsheetText(file.$id),
      guardSpreadsheetText(file.name),
      guardSpreadsheetText(file.key || file.name),
      guardSpreadsheetText(file.mimeType),
      sizeOriginal(file),
      guardSpreadsheetText(file.$createdAt),
      guardSpreadsheetText(file.$updatedAt),
    ]),
  )
}
