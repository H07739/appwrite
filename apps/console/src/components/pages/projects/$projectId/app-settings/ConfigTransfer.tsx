import { useEffect, useRef, useState } from 'react'
import { ArrowRightLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useT } from '@/lib/i18n/translate'
import {
  bundle,
  parseBundle,
  transferBytes,
  missingKeys,
  importMissing,
  type TransferEntry,
} from './transfer'

type Props = {
  entries: TransferEntry[]
  visible: TransferEntry[]
  disabled: boolean
  create: (entry: TransferEntry & { enabled: false }) => Promise<unknown>
  refresh: () => Promise<unknown>
}

export function ConfigTransfer({
  entries,
  visible,
  disabled,
  create,
  refresh,
}: Props) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [incoming, setIncoming] = useState<TransferEntry[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState('')
  const stop = useRef(false)
  const pending = missingKeys(incoming, entries)
  const pendingSet = new Set(pending.map((entry) => entry.key))

  useEffect(() => {
    stop.current = false
    return () => {
      stop.current = true
    }
  }, [])

  function download() {
    setError('')
    const blob = new Blob([bundle(visible)], { type: 'application/json' })
    if (blob.size > transferBytes) {
      setError(t('This export exceeds 4 MiB. Narrow the search and try again.'))
      return
    }
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'remote-config.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function read(file: File) {
    setIncoming([])
    setError('')
    setSummary('')
    if (file.size > transferBytes) {
      setError(t('Choose a JSON file up to 4 MiB.'))
      return
    }
    setBusy(true)
    try {
      const parsed = parseBundle(await file.text())
      if (!parsed)
        setError(
          t(
            'Invalid config file. Check the keys, types and values, or export a new copy.',
          ),
        )
      else setIncoming(parsed)
    } catch {
      setError(t('Could not read the selected file.'))
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    if (busy || !pending.length) return
    setBusy(true)
    setError('')
    const total = String(pending.length)
    const count = (n: number) =>
      setSummary(
        t('Processed {count} of {total} settings.')
          .replace('{count}', String(n))
          .replace('{total}', total),
      )
    count(0)
    try {
      const { added, skipped } = await importMissing(
        pending,
        create,
        count,
        () => stop.current,
      )
      setSummary(
        t('Created {added} disabled settings. Skipped {skipped} existing keys.')
          .replace('{added}', String(added))
          .replace(
            '{skipped}',
            String(incoming.length - pending.length + skipped),
          ),
      )
      setIncoming([])
    } catch {
      setError(
        t(
          'Import stopped. Saved settings remain disabled. Review the list and retry to add missing keys.',
        ),
      )
    } finally {
      try {
        await refresh()
      } finally {
        setBusy(false)
      }
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return
        setOpen(next)
        setIncoming([])
        setError('')
        setSummary('')
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" disabled={disabled}>
          <ArrowRightLeft className="size-4" aria-hidden />
          {t('Transfer settings')}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('Transfer settings')}</DialogTitle>
          <DialogDescription>
            {t(
              'Move app settings between projects. The JSON file contains the matching values in plain text. Keep it private.',
            )}
          </DialogDescription>
        </DialogHeader>
        <Button
          type="button"
          variant="outline"
          onClick={download}
          disabled={busy || !visible.length}
        >
          {t('Export matching settings')} ({visible.length})
        </Button>
        <label className="grid min-w-0 gap-2 border-t pt-4 text-sm">
          {t('Import settings from JSON')}
          <Input
            type="file"
            accept="application/json,.json"
            disabled={busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void read(file)
            }}
          />
        </label>
        {incoming.length > 0 && (
          <>
            <p className="text-sm text-muted-foreground">
              {t(
                'Existing keys will be skipped. All new settings start disabled.',
              )}
            </p>
            <ul className="max-h-52 overflow-y-auto rounded-lg border p-3 text-sm">
              {incoming.map((entry) => (
                <li
                  key={entry.key}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-1"
                >
                  <code dir="ltr" className="break-all">
                    {entry.key}
                  </code>
                  <span>
                    {pendingSet.has(entry.key)
                      ? entry.type
                      : t('Already exists')}
                  </span>
                </li>
              ))}
            </ul>
            <Button
              type="button"
              onClick={() => void save()}
              disabled={busy || !pending.length}
            >
              {t('Import new settings')} ({pending.length})
            </Button>
          </>
        )}
        {summary && (
          <p className="text-sm" role="status">
            {summary}
          </p>
        )}
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}
