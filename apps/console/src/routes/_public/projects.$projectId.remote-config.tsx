import { createFileRoute } from '@tanstack/react-router'
import { View } from '@/components/pages/projects/$projectId/remote-config/View'
import { pageTitle } from '@/lib/utils/page-title'

export const Route = createFileRoute(
  '/_public/projects/$projectId/remote-config',
)({
  head: () => ({ meta: [{ title: pageTitle('Remote config') }] }),
  component: RemoteConfig,
})

function RemoteConfig() {
  const { projectId } = Route.useParams()
  return <View key={projectId} projectId={projectId} />
}
