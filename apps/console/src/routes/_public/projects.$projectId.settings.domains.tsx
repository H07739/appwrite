import { createFileRoute, Outlet } from '@tanstack/react-router'
import {
  projectQueryOptions,
  projectDomainsQueryOptions,
  organizationDomainsQueryOptions,
} from '@/lib/react-query/hooks'
import { DOMAINS_DEFAULT_PAGE_SIZE } from '@/lib/react-query/hooks/constants'
import { isCloudProfile } from '@/lib/console-profiles'
import { organizationDomainQueryOptions } from '@/lib/react-query/hooks/organization-domain'
import { pageTitle } from '@/lib/utils/page-title'

export const Route = createFileRoute(
  '/_public/projects/$projectId/settings/domains',
)({
  head: () => ({ meta: [{ title: pageTitle('Domains', 'Settings') }] }),
  loader: async ({ params, context }) => {
    if (typeof window === 'undefined') return

    const { projectId } = params
    const { queryClient } = context

    // Fetch project first (region and teamId needed for domains)
    const projectData = await queryClient.ensureQueryData(
      projectQueryOptions(projectId),
    )

    // Prefetch critical domains data before rendering to prevent layout shift
    await Promise.all([
      queryClient.ensureQueryData(
        projectDomainsQueryOptions(
          projectId,
          projectData?.region,
          0,
          DOMAINS_DEFAULT_PAGE_SIZE,
          '',
        ),
      ),
      projectData?.teamId
        ? isCloudProfile()
          ? queryClient.prefetchQuery(organizationDomainsQueryOptions(projectData.teamId, 0, 500))
          : queryClient.prefetchQuery(organizationDomainQueryOptions(projectData.teamId))
        : Promise.resolve(),
    ])
  },
  component: SettingsDomainsLayout,
})

function SettingsDomainsLayout() {
  return <Outlet />
}
