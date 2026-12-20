import { createFileRoute } from '@tanstack/react-router'
import { View } from '@/components/pages/projects/$projectId/app-settings/View'
import { pageTitle } from '@/lib/utils/page-title'

export const Route = createFileRoute(
  '/_public/projects/$projectId/app-settings',
)({
  head: () => ({ meta: [{ title: pageTitle('App settings') }] }),
  component: AppSettings,
})

function AppSettings() {
  const { projectId } = Route.useParams()
  return <View key={projectId} projectId={projectId} />
}
