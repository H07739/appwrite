import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FolderPlus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { sdk } from '@/lib/appwrite/sdk'
import { useT } from '@/lib/i18n/translate'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import { EXTERNAL_SERVICES_API_ID } from '@/lib/api-explorer/external-services-spec'
import {
  sectionContractDocumentationKey,
  sectionOverviewId,
} from '@/lib/api-explorer/project-external-services'
import { Contracts } from './Contracts'

type Environment = 'test' | 'production'
type Section = { id: string; name: string; environment: Environment }

export function Sections({ projectId }: { projectId: string }) {
  const t = useT()
  const client = sdk.forProject(projectId).project.client
  const url = new URL(client.config.endpoint + '/external-service-sections')
  const cache = useQueryClient()
  const queryKey = ['project', projectId, 'external-service-sections']
  const list = useQuery<{ sections: Section[] }>({
    queryKey,
    queryFn: () => client.call('get', url),
  })
  const [selected, setSelected] = useState<Section | null>(null)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [environment, setEnvironment] = useState<Environment>('test')
  const create = useMutation({
    mutationFn: (): Promise<Section> =>
      client.call(
        'post',
        url,
        { 'content-type': 'application/json' },
        { name: name.trim(), environment },
      ),
    onSuccess: (section) => {
      cache.setQueryData<{ sections: Section[] }>(queryKey, (previous) => ({
        sections: [...(previous?.sections ?? []), section],
      }))
      void cache.invalidateQueries({ queryKey })
      void cache.invalidateQueries({
        queryKey: sectionContractDocumentationKey(projectId),
      })
      setAdding(false)
      setName('')
      setEnvironment('test')
    },
  })
  if (selected) {
    return (
      <main className="mx-auto w-full max-w-3xl space-y-5 p-4 sm:p-6">
        <Button
          variant="outline"
          type="button"
          onClick={() => setSelected(null)}
        >
          {t('Back to sections')}
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="min-w-0 break-all text-2xl font-semibold">
            <bdi>{selected.name}</bdi>
          </h1>
          <Button asChild variant="outline">
            <Link
              to="/projects/$projectId/playground"
              params={{ projectId }}
              search={{
                service: EXTERNAL_SERVICES_API_ID,
                operation: sectionOverviewId(selected.id, selected.environment),
              }}
            >
              {t('Section documentation')}
            </Link>
          </Button>
        </div>
        <Contracts
          key={selected.id}
          projectId={projectId}
          sectionId={selected.id}
          environment={selected.environment}
        />
      </main>
    )
  }
  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">
          {t('External service sections')}
        </h1>
        {!adding && (
          <Button
            type="button"
            onClick={() => {
              create.reset()
              setAdding(true)
            }}
          >
            <Plus aria-hidden="true" />
            {t('New section')}
          </Button>
        )}
      </div>
      {adding && (
        <form
          className="grid gap-4 rounded-xl border border-border p-4"
          onSubmit={(event) => {
            event.preventDefault()
            if (name.trim() && !create.isPending) create.mutate()
          }}
        >
          <h2 className="font-semibold">{t('New section')}</h2>
          <label className="grid gap-2 text-sm">
            {t('Section name')}
            <Input
              autoFocus
              required
              maxLength={128}
              dir="auto"
              value={name}
              disabled={create.isPending}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <fieldset disabled={create.isPending}>
            <legend className="mb-2 text-sm">{t('Section environment')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(['test', 'production'] as const).map((item) => (
                <label
                  key={item}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border p-3 has-checked:border-primary"
                >
                  <input
                    type="radio"
                    name="section-environment"
                    checked={environment === item}
                    onChange={() => setEnvironment(item)}
                  />
                  {t(item === 'test' ? 'Test' : 'Production')}
                </label>
              ))}
            </div>
          </fieldset>
          {create.error && (
            <p role="alert" className="text-sm text-destructive">
              {getErrorMessage(create.error)}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!name.trim() || create.isPending}>
              {t('Create section')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={create.isPending}
              onClick={() => setAdding(false)}
            >
              {t('Cancel')}
            </Button>
          </div>
        </form>
      )}
      {list.isPending ? (
        <p role="status">{t('Loading sections…')}</p>
      ) : list.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {getErrorMessage(list.error)}
        </p>
      ) : list.data.sections.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {list.data.sections.map((section) => (
            <li key={section.id}>
              <button
                type="button"
                className="flex min-h-12 w-full items-center justify-between gap-3 p-4 text-start hover:bg-muted"
                onClick={() => setSelected(section)}
              >
                <bdi className="min-w-0 break-all font-medium">
                  {section.name}
                </bdi>
                <span className="shrink-0 rounded-full bg-muted px-3 py-1 text-xs">
                  {t(section.environment === 'test' ? 'Test' : 'Production')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !adding && (
          <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-border py-10 text-muted-foreground">
            <FolderPlus aria-hidden="true" />
            <span>{t('No sections yet')}</span>
          </div>
        )
      )}
    </main>
  )
}
