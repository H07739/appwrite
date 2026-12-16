import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useT } from '@/lib/i18n/translate'
import {
  getOrganizationDomain,
  organizationDomainQueryOptions,
  updateOrganizationDomain,
} from '@/lib/react-query/hooks/organization-domain'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import { domainFieldError } from '@/lib/utils/proxy-domains'

export function SelfHostedDomain({ orgId }: { orgId: string }) {
  const t = useT()
  const queryClient = useQueryClient()
  const options = organizationDomainQueryOptions(orgId, true)
  const domainQuery = useQuery(options)
  const saved = domainQuery.data
  const [draft, setDraft] = useState<string>()
  const value = draft ?? saved?.domain ?? ''
  const normalized = value.trim().toLowerCase()
  const error = normalized ? domainFieldError(normalized, true, t) : ''

  const save = useMutation({
    mutationFn: (domain: string) => updateOrganizationDomain(orgId, domain),
    onSuccess: (result) => {
      queryClient.setQueryData(options.queryKey, result)
      queryClient.setQueryData(
        organizationDomainQueryOptions(orgId).queryKey,
        result,
      )
      setDraft(undefined)
    },
  })
  const verify = useMutation({
    mutationFn: () => getOrganizationDomain(orgId, true),
    onSuccess: (result) => queryClient.setQueryData(options.queryKey, result),
  })
  const pending = save.isPending || verify.isPending

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      <section className="space-y-4 rounded-xl border border-border bg-card p-6">
        <header className="space-y-1">
          <h2 className="text-lg font-semibold">{t('Organization domain')}</h2>
          <p className="text-sm text-muted-foreground">
            {t(
              'Verify a domain to use its subdomains for project API endpoints.',
            )}
          </p>
        </header>
        {domainQuery.isError && !saved && (
          <p role="alert" className="text-sm text-destructive">
            {getErrorMessage(domainQuery.error)}
          </p>
        )}
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (!pending && !error && normalized !== saved?.domain)
              save.mutate(normalized)
          }}
        >
          <Label htmlFor="organization-domain">{t('Domain name')}</Label>
          <Input
            id="organization-domain"
            value={value}
            onChange={(event) => setDraft(event.target.value)}
            dir="ltr"
            placeholder="example.com"
            disabled={domainQuery.isPending || pending}
            aria-invalid={!!error}
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              disabled={
                !saved ||
                pending ||
                !!error ||
                !normalized ||
                normalized === saved.domain
              }
            >
              {t('Save')}
            </Button>
            {saved?.domain && (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => save.mutate('')}
              >
                {t('Remove')}
              </Button>
            )}
          </div>
        </form>
        {saved?.domain && (
          <div className="space-y-3 border-t border-border pt-4">
            <p className="text-sm text-muted-foreground">
              {t(
                'Add this TXT record in your DNS provider, then verify ownership.',
              )}
            </p>
            <dl className="space-y-2 text-sm">
              <div>
                <dt>{t('Name')}</dt>
                <dd>
                  <code dir="ltr" className="break-all">
                    {saved.recordName}
                  </code>
                </dd>
              </div>
              <div>
                <dt>{t('Value')}</dt>
                <dd>
                  <code dir="ltr" className="break-all">
                    {saved.recordValue}
                  </code>
                </dd>
              </div>
            </dl>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => verify.mutate()}
            >
              {t('Verify')}
            </Button>
            {saved.verified !== null && (
              <p role="status" className="text-sm">
                {saved.verified
                  ? t('Domain verified successfully')
                  : t('The ownership TXT record was not found.')}
              </p>
            )}
          </div>
        )}
        {(save.error || verify.error) && (
          <p role="alert" className="text-sm text-destructive">
            {getErrorMessage(save.error ?? verify.error)}
          </p>
        )}
      </section>
    </div>
  )
}
