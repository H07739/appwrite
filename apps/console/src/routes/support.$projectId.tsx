import { createFileRoute } from '@tanstack/react-router'
import { SupportSignIn } from '@/components/pages/support/SupportSignIn'
import { pageTitle } from '@/lib/utils/page-title'

export const Route = createFileRoute('/support/$projectId')({
  ssr: false,
  head: () => ({ meta: [{ title: pageTitle('Customer support') }] }),
  component: CustomerSupport,
})

function CustomerSupport() {
  const { projectId } = Route.useParams()
  return <SupportSignIn key={projectId} projectId={projectId} />
}
