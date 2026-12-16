import { createFileRoute } from '@tanstack/react-router'
import { View } from '@/components/pages/projects/$projectId/visitor-map/View'
import { pageTitle } from '@/lib/utils/page-title'

export const Route = createFileRoute(
  '/_public/projects/$projectId/visitor-map',
)({
  head: () => ({ meta: [{ title: pageTitle('Visitor map') }] }),
  component: VisitorMap,
})

function VisitorMap() {
  const { projectId } = Route.useParams()
  return <View key={projectId} projectId={projectId} />
}
