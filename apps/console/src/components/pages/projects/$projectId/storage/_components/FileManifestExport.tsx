import { useState } from 'react'
import { FileDown } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { downloadBlob } from '@/lib/analytics/export/archive'
import { useI18n } from '@/lib/i18n'
import { useT } from '@/lib/i18n/translate'
import { formatBytes } from '@/lib/utils/mock-data'
import {
  fileManifestCsv,
  manifestBytes,
  manifestRows,
  type FileManifestEntry,
} from './file-manifest'

export function FileManifestExport({
  bucketId,
  files,
  selectedIds,
  disabled,
}: {
  bucketId: string
  files: readonly FileManifestEntry[]
  selectedIds: ReadonlySet<string>
  disabled?: boolean
}) {
  const t = useT()
  const { language } = useI18n()
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState<'selected' | 'page'>('page')
  const pageFiles = manifestRows(files, bucketId)
  const selectedFiles = pageFiles.filter((file) => selectedIds.has(file.$id))
  const manifest = scope === 'selected' ? selectedFiles : pageFiles
  const count = new Intl.NumberFormat(language)
  const title = t('Export file manifest')

  function exportFiles() {
    if (disabled || !manifest.length) return
    const name = bucketId.replace(/[^\w.-]/g, '-')
    downloadBlob(
      new Blob([fileManifestCsv(manifest)], { type: 'text/csv;charset=utf-8' }),
      name + '-file-manifest.csv',
    )
    setOpen(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setScope(selectedFiles.length ? 'selected' : 'page')
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={title}
          disabled={disabled || !pageFiles.length}
        >
          <FileDown className="size-4" aria-hidden />
          <span className="hidden md:inline">{title}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {t(
              'Download file metadata from this page as CSV. The export contains file information only.',
            )}
          </DialogDescription>
        </DialogHeader>
        <fieldset className="grid gap-3">
          <legend className="mb-2 text-sm font-medium">
            {t('Choose files to export')}
          </legend>
          <label className="flex gap-2 text-sm">
            <input
              type="radio"
              name="manifest-scope"
              value="selected"
              checked={scope === 'selected'}
              disabled={!selectedFiles.length}
              onChange={() => setScope('selected')}
            />
            {t('Selected files on this page')}
          </label>
          <label className="flex gap-2 text-sm">
            <input
              type="radio"
              name="manifest-scope"
              value="page"
              checked={scope === 'page'}
              onChange={() => setScope('page')}
            />
            {t('All files on this page')}
          </label>
        </fieldset>
        <p className="text-sm text-muted-foreground" role="status">
          {t('{count} files · {size}')
            .replace('{count}', count.format(manifest.length))
            .replace('{size}', formatBytes(manifestBytes(manifest)))}
        </p>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
          >
            {t('Cancel')}
          </Button>
          <Button
            type="button"
            disabled={disabled || !manifest.length}
            onClick={exportFiles}
          >
            {t('Download CSV')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
