import { createFileRoute } from '@tanstack/react-router'
import { useAuth } from '@/components/global/auth/RequireAuth'
import { SupportDesk } from '@/components/pages/support/SupportDesk'
import { sdk } from '@/lib/appwrite/sdk'
import { pageTitle } from '@/lib/utils/page-title'

export const Route = createFileRoute('/_public/projects/$projectId/support')({
  head: () => ({ meta: [{ title: pageTitle('Customer support') }] }),
  component: ProjectSupport,
})

function ProjectSupport() {
  const { projectId } = Route.useParams()
  const { account } = useAuth()
  if (!account) return null

  return (
    <SupportDesk
      key={projectId + account.$id}
      identity={account.$id}
      projectId={projectId}
      client={sdk.forProject(projectId).client}
      staff
    />
  )
}
