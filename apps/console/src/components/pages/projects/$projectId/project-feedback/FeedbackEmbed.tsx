import { useState } from 'react'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { getProjectApiEndpoint } from '@/lib/appwrite/sdk'
import { useI18n } from '@/lib/i18n'
import { useT } from '@/lib/i18n/translate'
import { feedbackWidget, type WidgetLanguage } from './feedback-widget'

export function FeedbackEmbed({ projectId }: { projectId: string }) {
  const t = useT()
  const { language } = useI18n()
  const [locale, setLocale] = useState<WidgetLanguage>(
    language === 'ar' ? 'ar' : 'en',
  )
  const endpoint = getProjectApiEndpoint(projectId)
  const snippet = feedbackWidget(endpoint, projectId, locale)
  return (
    <details className="min-w-0 rounded-xl border border-border p-4">
      <summary className="cursor-pointer font-medium">
        {t('Add the feedback form to your website')}
      </summary>
      <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 content-start gap-3">
          <p className="text-sm text-muted-foreground">
            {t(
              'Register your website as a Web platform, enable feedback and paste this HTML on a page where users sign in with a project session cookie.',
            )}
          </p>
          <label className="grid gap-1 text-sm">
            {t('Feedback form language')}
            <select
              className="min-h-9 rounded-md border border-input bg-background px-2 text-sm"
              value={locale}
              onChange={(e) => setLocale(e.target.value as WidgetLanguage)}
            >
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
          </label>
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(snippet)
                toast.success(t('Feedback form copied'))
              } catch {
                toast.error(
                  t('Could not copy the form. Select the HTML below.'),
                )
              }
            }}
          >
            <Copy aria-hidden className="size-4" />
            {t('Copy form HTML')}
          </Button>
          <pre
            dir="ltr"
            className="max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs"
          >
            <code>{snippet}</code>
          </pre>
        </div>
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">
            {t('Preview only. This form cannot send feedback here.')}
          </p>
          <iframe
            sandbox=""
            className="h-[25rem] w-full border-none"
            title={t('Feedback form preview')}
            srcDoc={feedbackWidget(endpoint, projectId, locale, true)}
          />
        </div>
      </div>
    </details>
  )
}
