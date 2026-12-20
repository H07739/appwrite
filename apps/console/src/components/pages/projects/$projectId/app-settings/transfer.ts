import {
  configTypes,
  validConfigKey,
  validateConfigValue,
  type ConfigType,
} from './values'

export type TransferEntry = { key: string; type: ConfigType; value: string }
const format = 'appwrite.remote-config.v1'
export const transferBytes = 4 * 1024 * 1024

export function bundle(entries: readonly TransferEntry[]) {
  return JSON.stringify(
    {
      format,
      entries: entries.map(({ key, type, value }) => ({ key, type, value })),
    },
    null,
    2,
  )
}

export function parseBundle(text: string): TransferEntry[] | null {
  try {
    const data = JSON.parse(text)
    if (
      data?.format !== format ||
      !Array.isArray(data.entries) ||
      !data.entries.length
    )
      return null
    const keys = new Set<string>()
    const entries: TransferEntry[] = []
    for (const entry of data.entries) {
      if (
        !entry ||
        typeof entry.key !== 'string' ||
        !validConfigKey(entry.key) ||
        keys.has(entry.key) ||
        !configTypes.includes(entry.type) ||
        typeof entry.value !== 'string' ||
        validateConfigValue(entry.type, entry.value) ||
        entry.value.includes('\0')
      )
        return null
      keys.add(entry.key)
      entries.push({ key: entry.key, type: entry.type, value: entry.value })
    }
    return entries
  } catch {
    return null
  }
}

export function missingKeys(
  entries: readonly TransferEntry[],
  current: readonly TransferEntry[],
) {
  const existing = new Set(current.map(({ key }) => key))
  return entries.filter(({ key }) => !existing.has(key))
}

export async function importMissing(
  entries: readonly TransferEntry[],
  create: (entry: TransferEntry & { enabled: false }) => Promise<unknown>,
  onProgress: (count: number) => void,
  aborted: () => boolean,
) {
  let added = 0
  let skipped = 0
  for (const { key, type, value } of entries) {
    if (aborted()) break
    try {
      await create({ key, type, value, enabled: false })
      added++
    } catch (error) {
      if (
        typeof error !== 'object' ||
        !error ||
        !('code' in error) ||
        error.code !== 409
      )
        throw error
      skipped++
    }
    onProgress(added + skipped)
  }
  return { added, skipped }
}
