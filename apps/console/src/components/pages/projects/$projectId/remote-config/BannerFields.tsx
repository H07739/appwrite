import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/lib/i18n/translate'
import type { Banner } from './banner'

export function BannerFields({
  banner,
  onChange,
}: {
  banner: Banner
  onChange: (next: Banner) => void
}) {
  const t = useT()
  return (
    <>
      <label className="grid gap-1 text-sm">
        {t('Announcement title')}
        <Input
          required
          dir="auto"
          maxLength={120}
          value={banner.title}
          onInput={(event) =>
            onChange({ ...banner, title: event.currentTarget.value })
          }
        />
      </label>
      <label className="grid gap-1 text-sm">
        {t('Announcement text')}
        <Textarea
          required
          dir="auto"
          maxLength={800}
          value={banner.message}
          onInput={(event) =>
            onChange({ ...banner, message: event.currentTarget.value })
          }
        />
      </label>
      <label className="grid gap-1 text-sm">
        {t('Announcement style')}
        <select
          className="min-h-9 rounded-md border border-input bg-background px-2 text-sm"
          value={banner.tone}
          onChange={(event) =>
            onChange({
              ...banner,
              tone: event.currentTarget.value as Banner['tone'],
            })
          }
        >
          <option value="info">{t('Information')}</option>
          <option value="success">{t('Success')}</option>
          <option value="warning">{t('Warning')}</option>
        </select>
      </label>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-sm">
          {t('Display from (UTC)')}
          <Input
            type="date"
            dir="ltr"
            max={banner.endsOn || '9999-12-31'}
            value={banner.startsOn}
            onChange={(event) =>
              onChange({ ...banner, startsOn: event.currentTarget.value })
            }
          />
        </label>
        <label className="grid min-w-0 gap-1 text-sm">
          {t('Display through (UTC)')}
          <Input
            type="date"
            dir="ltr"
            min={banner.startsOn || '0001-01-01'}
            max="9999-12-31"
            value={banner.endsOn}
            onChange={(event) =>
              onChange({ ...banner, endsOn: event.currentTarget.value })
            }
          />
        </label>
      </div>
      {banner.endsOn && banner.startsOn > banner.endsOn && (
        <p role="alert" className="text-sm text-destructive">
          {t('The end date must be on or after the start date.')}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {t(
          'Dates only control display in the example. Signed-in users can read the entire enabled announcement at any time.',
        )}
      </p>
      <aside
        aria-label={t('Announcement preview')}
        className={
          'grid min-w-0 gap-1 rounded-md border p-3 text-sm [overflow-wrap:anywhere] ' +
          {
            info: 'border-blue-500/60 bg-blue-500/10',
            success: 'border-green-500/60 bg-green-500/10',
            warning: 'border-amber-500/60 bg-amber-500/10',
          }[banner.tone]
        }
      >
        <strong dir="auto">{banner.title || t('Announcement preview')}</strong>
        <p className="whitespace-pre-wrap" dir="auto">
          {banner.message}
        </p>
      </aside>
    </>
  )
}
