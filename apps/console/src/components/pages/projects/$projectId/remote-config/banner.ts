export const bannerKey = 'app_announcement'
export type Banner = {
  kind: 'announcement-v1'
  title: string
  message: string
  tone: 'info' | 'success' | 'warning'
  startsOn: string
  endsOn: string
}

export const defaultBanner: Banner = {
  kind: 'announcement-v1',
  title: '',
  message: '',
  tone: 'info',
  startsOn: '',
  endsOn: '',
}

function validDate(value: unknown) {
  if (value === '') return true
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false
  const day = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(day.valueOf()) && day.toISOString().startsWith(value)
}

// Only offer the form for our own version. Other schemas remain editable as plain JSON.
export function parseBanner(value: string): Banner | undefined {
  try {
    const data = JSON.parse(value)
    if (
      data?.kind === defaultBanner.kind &&
      typeof data.title === 'string' &&
      typeof data.message === 'string' &&
      ['info', 'success', 'warning'].includes(data.tone) &&
      validDate(data.startsOn) &&
      validDate(data.endsOn) &&
      Object.keys(data).length === Object.keys(defaultBanner).length
    )
      return data
  } catch {
    return undefined
  }
}

export function validBanner(data: Banner) {
  return (
    Boolean(data.title.trim() && data.message.trim()) &&
    (!data.endsOn || !data.startsOn || data.startsOn <= data.endsOn)
  )
}

// Called after the regular authenticated fetch. Dates control display, not access.
export const bannerExample = [
  'const banner = values.app_announcement;',
  'const today = new Date().toISOString().slice(0, 10);',
  'const target = document.getElementById("app-announcement");',
  'if (target) {',
  '  target.replaceChildren();',
  '  target.hidden = true;',
  '  if (banner?.kind === "announcement-v1" &&',
  '      (!banner.startsOn || banner.startsOn <= today) &&',
  '      (!banner.endsOn || today <= banner.endsOn)) {',
  '    const title = document.createElement("strong");',
  '    title.textContent = banner.title;',
  '    const message = document.createElement("p");',
  '    message.textContent = banner.message;',
  '    target.append(title, message);',
  '    target.dataset.tone = banner.tone;',
  '    target.dir = "auto";',
  '    target.hidden = false;',
  '  }',
  '}',
].join('\n')
