import { createFileRoute } from '@tanstack/react-router'
import { View } from '@/components/pages/projects/$projectId/project-tasks/View'
import { pageTitle } from '@/lib/utils/page-title'

export const Route = createFileRoute(
  '/_public/projects/$projectId/project-tasks',
)({
  head: () => ({ meta: [{ title: pageTitle('Project tasks') }] }),
  component: ProjectTasks,
})

function ProjectTasks() {
  const { projectId } = Route.useParams()
  return <View key={projectId} projectId={projectId} />
}
