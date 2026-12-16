import { useLocation } from '@tanstack/react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Github } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { sdk } from '@/lib/appwrite/sdk'
import { useHashScroll } from '@/lib/hooks/useHashScroll'
import { useT } from '@/lib/i18n/translate'

type SetupStatus = {
  configured: boolean
  canConfigure: boolean
  httpsReady: boolean
}

type Registration = {
  manifest: Record<string, unknown>
  state: string
}

export function GitHubSetup({
  projectId,
  getGitHubAuthUrl,
}: {
  projectId: string
  getGitHubAuthUrl: () => string
}) {
  const t = useT()
  const location = useLocation()
  const result = new URLSearchParams(location.searchStr).get('githubSetup')

  const { data } = useQuery({
    queryKey: ['github-app-setup', projectId],
    queryFn: async (): Promise<SetupStatus> => {
      const { client } = sdk.forProject(projectId)
      return client.call(
        'get',
        new URL(client.config.endpoint + '/vcs/github/setup'),
      )
    },
    retry: false,
  })
  useHashScroll(
    !!data && location.hash.replace(/^#/, '') === 'github-setup',
    location.hash,
  )

  const setup = useMutation({
    mutationFn: async (): Promise<Registration> => {
      const { client } = sdk.forProject(projectId)
      return client.call(
        'post',
        new URL(client.config.endpoint + '/vcs/github/setup'),
        {
          'content-type': 'application/json',
        },
        {},
      )
    },
    onSuccess: ({ manifest, state }) => {
      const github = new URL('https://github.com/settings/apps/new')
      github.searchParams.set('state', state)
      const form = document.createElement('form')
      form.action = github.href
      form.method = 'post'

      const input = document.createElement('input')
      input.type = 'hidden'
      input.name = 'manifest'
      input.value = JSON.stringify(manifest)
      form.append(input)
      document.body.append(form)
      form.submit()
    },
  })

  if (
    !data ||
    (data.configured && result !== 'connected') ||
    (!data.configured && !data.canConfigure)
  ) {
    return null
  }

  return (
    <section
      id="github-setup"
      className="space-y-3 rounded-xl border border-border bg-card/50 p-6"
    >
      <h3 className="text-[15px] font-semibold">{t('GitHub setup')}</h3>
      <p className="text-[13px] text-muted-foreground">
        {t(
          data.configured
            ? 'Your GitHub App is ready. Install it on GitHub and select the repositories for this project.'
            : 'Create a GitHub App for this server. Appwrite fills in the callback and webhook settings and saves the credentials automatically.',
        )}
      </p>

      {!data.configured && !data.httpsReady && (
        <Alert>
          <AlertDescription>
            {t(
              'Set a public HTTPS address for the Console before connecting GitHub.',
            )}
          </AlertDescription>
        </Alert>
      )}
      {!data.configured && (result === 'failed' || setup.isError) && (
        <Alert variant="destructive">
          <AlertDescription>
            {t('GitHub setup could not be completed. Start the setup again.')}
          </AlertDescription>
        </Alert>
      )}

      {data.configured ? (
        <Button variant="outline" asChild>
          <a href={getGitHubAuthUrl()}>
            <Github aria-hidden="true" />
            {t('Install GitHub App')}
          </a>
        </Button>
      ) : (
        <Button
          variant="outline"
          disabled={!data.httpsReady || setup.isPending}
          onClick={() => setup.mutate()}
        >
          <Github aria-hidden="true" />
          {t('Set up GitHub')}
        </Button>
      )}
    </section>
  )
}
