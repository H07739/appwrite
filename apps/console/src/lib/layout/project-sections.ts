type SectionLink = { id: string; label: string; comingSoon?: boolean }

export function readPinnedSections(value: string | null): string[] {
  if (!value) return []
  try {
    const saved: unknown = JSON.parse(value)
    return Array.isArray(saved)
      ? [...new Set(saved.filter((id): id is string => typeof id === 'string'))]
      : []
  } catch {
    return []
  }
}

function normalize(text: string) {
  return text
    .normalize('NFKD')
    .replace(/[\p{M}ـ]/gu, '')
    .replace(/[-_]+/g, ' ')
    .toLowerCase()
}

// Pins only reorder links which survived the current scope and feature checks.
export function projectSectionGroups<T extends SectionLink>(
  categories: { label: string; items: T[] }[],
  pins: string[],
  search: string,
  pinLabel: string,
) {
  const words = normalize(search).trim().split(/\s+/)
  const pinned = new Map<string, T>()
  const groups = categories
    .map(({ label, items }) => ({
      label,
      items: items.filter((item) => {
        const text = normalize([item.id, item.label, label].join(' '))
        if (!words.every((word) => text.includes(word))) return false
        if (item.comingSoon || !pins.includes(item.id)) return true
        pinned.set(item.id, item)
        return false
      }),
    }))
    .filter(({ items }) => items.length)
  if (pinned.size) {
    groups.unshift({
      label: pinLabel,
      items: pins.flatMap((id) => pinned.get(id) ?? []),
    })
  }
  return groups
}
