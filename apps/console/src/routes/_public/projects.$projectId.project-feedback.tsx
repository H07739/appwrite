import { createFileRoute } from '@tanstack/react-router'
import { View } from '@/components/pages/projects/$projectId/project-feedback/View'
import { pageTitle } from '@/lib/utils/page-title'

export const Route = createFileRoute(
  '/_public/projects/$projectId/project-feedback',
)({
  head: () => ({ meta: [{ title: pageTitle('Feedback inbox') }] }),
  component: ProjectFeedback,
})

function ProjectFeedback() {
  const { projectId } = Route.useParams()
  return <View key={projectId} projectId={projectId} />
}
