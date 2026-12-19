import { useEffect, useState } from 'react'
import { Copy, Download, QrCode } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useT } from '@/lib/i18n/translate'
import { sdk } from '@/lib/appwrite/sdk'
import {
  fetchAuthenticatedImageBlobUrl,
  revokeAuthenticatedImageBlobUrl,
} from '@/lib/appwrite/fetch-authenticated-image'
import { copyToClipboard } from '@/lib/utils/context-menu'
import { siteShareLink } from './share-link'

function SiteCode({ url, domain }: { url: string; domain: string }) {
  const t = useT()
  const [image, setImage] = useState<string>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let activeImage: string | undefined
    async function generate() {
      try {
        const source = sdk.forConsole.avatars.getQR({
          text: url,
          size: 768,
          margin: 4,
        })
        activeImage = await fetchAuthenticatedImageBlobUrl(
          source,
          controller.signal,
        )
        if (controller.signal.aborted)
          revokeAuthenticatedImageBlobUrl(activeImage)
        else setImage(activeImage)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      }
    }
    void generate()
    return () => {
      controller.abort()
      revokeAuthenticatedImageBlobUrl(activeImage)
    }
  }, [url, attempt])

  if (failed)
    return (
      <div className="grid justify-items-center gap-2">
        <p role="alert" className="text-sm text-destructive">
          {t('QR code could not be generated. Try again in a moment.')}
        </p>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setImage(undefined)
            setFailed(false)
            setAttempt(attempt + 1)
          }}
        >
          {t('Retry')}
        </Button>
      </div>
    )
  if (!image)
    return (
      <p role="status" className="text-sm">
        {t('Generating QR code…')}
      </p>
    )
  return (
    <div className="grid justify-items-center gap-3">
      <img
        src={image}
        className="size-48 rounded-md"
        alt={t('QR code to open site on mobile')}
        onError={() => setFailed(true)}
      />
      <Button asChild variant="outline">
        <a
          href={image}
          download={domain.replace(/[^a-z0-9.-]/gi, '-') + '-qr.png'}
        >
          <Download aria-hidden />
          {t('Download PNG')}
        </a>
      </Button>
    </div>
  )
}

export function ShareSite({
  domain,
  onClose,
}: {
  domain: string
  onClose: () => void
}) {
  const t = useT()
  const [path, setPath] = useState('/')
  const [tags, setTags] = useState({ source: '', medium: '', campaign: '' })
  const [generated, setGenerated] = useState('')
  const [copied, setCopied] = useState('')
  const url = siteShareLink(domain, path, tags)
  const fields = [
    ['source', t('Campaign source'), 'newsletter'],
    ['medium', t('Campaign medium'), 'email'],
    ['campaign', t('Campaign name'), 'launch'],
  ] as const
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('Share site')}</DialogTitle>
          <DialogDescription>
            {t(
              'Choose a public page. Keep private data out of links and QR codes.',
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-4">
          <label className="grid gap-1 text-sm">
            {t('Page path')}
            <Input
              dir="ltr"
              maxLength={256}
              placeholder="/offers"
              value={path}
              onChange={(event) => setPath(event.target.value)}
            />
          </label>
          <details className="min-w-0">
            <summary className="cursor-pointer text-sm">
              {t('Campaign parameters (optional)')}
            </summary>
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
              {fields.map(([name, label, example]) => (
                <label className="grid min-w-0 gap-1 text-sm" key={name}>
                  {label}
                  <Input
                    dir="auto"
                    maxLength={80}
                    placeholder={example}
                    value={tags[name]}
                    onChange={(event) =>
                      setTags({ ...tags, [name]: event.target.value })
                    }
                  />
                </label>
              ))}
            </div>
          </details>
          {url ? (
            <>
              <output
                dir="ltr"
                className="block break-all rounded-md border p-3 font-mono text-xs"
              >
                {url}
              </output>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={async () => {
                    if (
                      await copyToClipboard(t('Copy link'), url, {
                        showToast: false,
                      })
                    )
                      setCopied(url)
                  }}
                >
                  <Copy aria-hidden />
                  {copied === url ? t('Link copied') : t('Copy link')}
                </Button>
                <Button
                  type="button"
                  onClick={() => setGenerated(url)}
                  disabled={generated === url}
                >
                  <QrCode aria-hidden />
                  {t('Generate QR code')}
                </Button>
              </div>
              {generated === url && (
                <SiteCode key={url} url={url} domain={domain} />
              )}
            </>
          ) : (
            <p role="alert" className="text-sm text-destructive">
              {t(
                'Use a path like /offers without query parameters or fragments. Keep the encoded link within 512 characters.',
              )}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
