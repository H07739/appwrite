import { useQuery } from '@tanstack/react-query'
import { UserSelector } from '@/components/global/shared/UserSelector'
import { Button } from '@/components/ui/button'
import { useT } from '@/lib/i18n/translate'
import { fetchUser } from '@/lib/react-query/hooks'
import { DEFAULT_STALE_TIME } from '@/lib/react-query/hooks/constants'

const maxUsers = 50

export function AudienceUsers({
  projectId,
  userIds,
  onChange,
}: {
  projectId: string
  userIds: string[]
  onChange: (ids: string[]) => void
}) {
  const t = useT()
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="mb-1 text-sm font-medium">
        {t('Users receiving this setting')}
      </legend>
      <UserSelector
        projectId={projectId}
        value=""
        placeholder="Choose a project user"
        disabled={userIds.length >= maxUsers}
        excludeIds={userIds}
        onValueChange={(id) => {
          if (id && !userIds.includes(id) && userIds.length < maxUsers) {
            onChange([...userIds, id])
          }
        }}
      />
      <p className="text-xs text-muted-foreground">
        {t('Choose up to 50 users by name or email.')}
      </p>
      {userIds.length > 0 && (
        <ul className="max-h-36 divide-y overflow-y-auto rounded-md border">
          {userIds.map((id) => (
            <AudienceUser
              key={id}
              projectId={projectId}
              id={id}
              remove={() => onChange(userIds.filter((userId) => userId !== id))}
            />
          ))}
        </ul>
      )}
    </fieldset>
  )
}

function AudienceUser({
  projectId,
  id,
  remove,
}: {
  projectId: string
  id: string
  remove: () => void
}) {
  const t = useT()
  const { data: user, isPending } = useQuery({
    queryKey: ['user', 'project', projectId, id],
    queryFn: () => fetchUser(projectId, id),
    staleTime: DEFAULT_STALE_TIME,
  })
  const label = user?.name || user?.email || user?.phone || id

  return (
    <li className="flex min-w-0 items-center justify-between gap-3 px-2 py-1">
      <span className="min-w-0 truncate text-sm" dir="auto">
        {isPending ? t('Loading users...') : label}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="shrink-0"
        aria-label={t('Remove selected user {name}').replace('{name}', label)}
        onClick={remove}
      >
        {t('Remove')}
      </Button>
    </li>
  )
}
