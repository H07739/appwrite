import { createFileRoute } from '@tanstack/react-router'
import { SupportSignIn } from '@/components/pages/support/SupportSignIn'
import { pageTitle } from '@/lib/utils/page-title'
import { markConsoleShell } from '@/styles/console-shell'

export const Route = createFileRoute('/support-agent/$projectId')({
  ssr: false,
  head: () => ({ meta: [{ title: pageTitle('Call center sign-in') }] }),
  loader: () => {
    markConsoleShell()
  },
  component: CallCenterSignIn,
})

function CallCenterSignIn() {
  const { projectId } = Route.useParams()
  return <SupportSignIn key={projectId} projectId={projectId} agent />
}
