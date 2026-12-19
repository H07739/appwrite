import { createFileRoute } from '@tanstack/react-router'
import { UserChats } from '@/components/pages/projects/$projectId/chats/UserChats'
import { pageTitle } from '@/lib/utils/page-title'
import { markConsoleShell } from '@/styles/console-shell'

export const Route = createFileRoute('/chat/$projectId')({
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({
    with:
      typeof search.with === 'string' &&
      /^[a-zA-Z0-9][\w.-]{0,35}$/.test(search.with)
        ? search.with
        : undefined,
  }),
  head: () => ({
    meta: [
      { title: pageTitle('Chats') },
      { name: 'robots', content: 'noindex,nofollow' },
      { name: 'referrer', content: 'no-referrer' },
    ],
  }),
  loader: () => {
    markConsoleShell()
  },
  component: ChatPage,
})
function ChatPage() {
  const { projectId } = Route.useParams()
  const contact = Route.useSearch().with
  return <UserChats key={projectId} projectId={projectId} contact={contact} />
}
