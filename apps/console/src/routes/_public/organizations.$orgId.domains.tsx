import { createFileRoute, Outlet, redirect } from '@tanstack/react-router'
import { isCloudProfile } from '@/lib/console-profiles'
import { canAccessOrganizationDomains } from '@/lib/console-rbac-loader'

export const Route = createFileRoute('/_public/organizations/$orgId/domains')({
  beforeLoad: async ({ params, context, location }) => {
    if (typeof window === 'undefined') return
    const { orgId } = params
    const { queryClient } = context
    if (!orgId) return
    const canAccess = await canAccessOrganizationDomains(queryClient, orgId)
    if (!canAccess) {
      throw redirect({
        to: '/organizations/$orgId',
        params: { orgId },
        replace: true,
      })
    }
    if (
      !isCloudProfile() &&
      location.pathname.replace(/\/$/, '') !== `/organizations/${orgId}/domains`
    ) {
      throw redirect({
        to: '/organizations/$orgId/domains',
        params: { orgId },
        replace: true,
      })
    }
  },
  component: DomainsLayout,
})

function DomainsLayout() {
  return <Outlet />
}
