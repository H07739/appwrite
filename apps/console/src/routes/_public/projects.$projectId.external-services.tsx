import { createFileRoute } from '@tanstack/react-router'
import { ExternalServices } from '@/components/pages/projects/$projectId/external-services/ExternalServices'
import { pageTitle } from '@/lib/utils/page-title'

export const Route = createFileRoute(
  '/_public/projects/$projectId/external-services',
)({
  head: () => ({ meta: [{ title: pageTitle('External service providers') }] }),
  component: ExternalServicesPage,
})

function ExternalServicesPage() {
  const { projectId } = Route.useParams()
  return <ExternalServices key={projectId} projectId={projectId} />
}
