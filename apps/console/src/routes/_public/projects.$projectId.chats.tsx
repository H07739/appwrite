import { createFileRoute } from '@tanstack/react-router'
import { View } from '@/components/pages/projects/$projectId/chats/View'
import { pageTitle } from '@/lib/utils/page-title'

export const Route = createFileRoute('/_public/projects/$projectId/chats')({
  head: () => ({ meta: [{ title: pageTitle('Chat API') }] }),
  component: ProjectChats,
})
function ProjectChats() {
  const { projectId } = Route.useParams()
  return <View key={projectId} projectId={projectId} />
}
