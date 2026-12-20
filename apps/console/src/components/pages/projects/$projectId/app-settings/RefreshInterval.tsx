import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'

export type RefreshSettings = {
  refreshIntervalSeconds: number
  revision: number
}

export function RefreshInterval({
  settings,
  save,
}: {
  settings: RefreshSettings
  save: (settings: RefreshSettings) => Promise<RefreshSettings>
}) {
  const t = useT()
  const [text, setText] = useState(String(settings.refreshIntervalSeconds))
  const [saved, setSaved] = useState(settings)
  const seconds = Number(text)
  const valid = /^\d+$/.test(text) && seconds >= 30 && seconds <= 86400
  const mutation = useMutation({
    mutationFn: (refreshIntervalSeconds: number) =>
      save({ refreshIntervalSeconds, revision: saved.revision }),
    onSuccess: (value) => {
      setSaved(value)
      setText(String(value.refreshIntervalSeconds))
    },
  })

  return (
    <form
      className="grid gap-3 rounded-xl border bg-card p-4 sm:p-5"
      onSubmit={(event) => {
        event.preventDefault()
        if (
          valid &&
          !mutation.isPending &&
          seconds !== saved.refreshIntervalSeconds
        ) {
          mutation.mutate(seconds)
        }
      }}
    >
      <div className="space-y-1">
        <h2 className="text-sm font-semibold">{t('Automatic refresh')}</h2>
        <p className="text-sm text-muted-foreground">
          {t(
            'Connected apps use this delay after each fetch. The new interval applies the next time an app fetches settings.',
          )}
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid max-w-full flex-1 gap-1.5 text-sm sm:max-w-56">
          {t('Refresh interval in seconds')}
          <Input
            name="refreshIntervalSeconds"
            type="number"
            min={30}
            max={86400}
            step={1}
            required
            value={text}
            disabled={mutation.isPending}
            onChange={(event) => {
              mutation.reset()
              setText(event.target.value)
            }}
          />
        </label>
        <Button
          type="submit"
          disabled={
            mutation.isPending ||
            !valid ||
            seconds === saved.refreshIntervalSeconds
          }
        >
          {t('Save refresh interval')}
        </Button>
      </div>
      {mutation.isSuccess && (
        <p role="status" className="text-sm">
          {t('Refresh interval saved.')}
        </p>
      )}
      {mutation.error && (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(mutation.error)}
        </p>
      )}
    </form>
  )
}
