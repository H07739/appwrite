import { createFileRoute } from '@tanstack/react-router'
import { Sections } from '@/components/pages/projects/$projectId/external-services/Sections'
import { pageTitle } from '@/lib/utils/page-title'

export const Route = createFileRoute(
  '/_public/projects/$projectId/external-services',
)({
  head: () => ({ meta: [{ title: pageTitle('External service providers') }] }),
  component: ExternalServicesPage,
})

function ExternalServicesPage() {
  const { projectId } = Route.useParams()
  return <Sections key={projectId} projectId={projectId} />
}
