import { useState, useEffect } from 'react'
import { Key } from 'lucide-react'
import { useParams } from '@tanstack/react-router'
import { toast } from 'sonner'
import { ServiceHeader } from '../shared/ServiceHeader'
import { ApiKeysList } from '../shared/ApiKeysList'
import { ApiKeyDrawer } from './ApiKeyDrawer'
import { ApiKeysEmptyState } from './_components/ApiKeysEmptyState'
import {
  useApiKeys,
  useCreateApiKey,
  useUpdateApiKey,
  useDeleteApiKey,
  fetchApiKeys,
  useProject,
  useOrganizationScopes,
} from '@/lib/react-query/hooks'
import { canCreateKey } from '@/lib/console-access-checks'
import { useConsoleProfile } from '@/hooks/use-console-profile'
import { useI18n } from '@/lib/i18n'
import { useT } from '@/lib/i18n/translate'
import type { ApiKey } from '../shared/ApiKeysList'
import { getErrorMessage } from '@/lib/utils/error-formatting'
import { closeDialogBeforeOverlayUnmount } from '@/lib/utils/overlay-lock'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/global/shared/EmptyState'
import { DateTooltip } from '@/components/global/shared/DateTooltip'
import type { Models } from '@appwrite.io/console'
import {
  expiryFilters,
  matchesKeyExpiration,
  summarizeKeyExpirations,
  type ExpiryFilter,
} from './key-expiration'

export type ApiKeysInitialData = {
  project?: Awaited<
    ReturnType<typeof import('@/lib/react-query/hooks').fetchProject>
  >
  apiKeys: ApiKey[]
  /** Raw listKeys response from loader; passed to useApiKeys to avoid duplicate fetch */
  apiKeysRaw?: Models.KeyList | null
}

type ViewProps = {
  initialData?: ApiKeysInitialData
}

const expiryLabels: Record<ExpiryFilter, string> = {
  all: 'All API keys',
  expired: 'Expired',
  within7: 'Expiring within 7 days',
  within30: 'Expiring within 30 days',
  never: 'No expiration',
}

export function View({ initialData }: ViewProps = {}) {
  const t = useT()
  const { language } = useI18n()
  const { projectId } = useParams({
    strict: false,
  })
  const [searchValue, setSearchValue] = useState('')
  const [expiryFilter, setExpiryFilter] = useState<ExpiryFilter>('all')
  const [currentTime, setCurrentTime] = useState(Date.now)
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false)
  const [updateDrawerOpen, setUpdateDrawerOpen] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [selectedKeyId, setSelectedKeyId] = useState<string | null>(null)
  const [copiedField, setCopiedField] = useState<string | null>(null)
  const [createdKeySecret, setCreatedKeySecret] = useState<string | null>(null)

  // Fetch API keys; pass loader prefetch as initialData to avoid duplicate fetch
  const { apiKeys: apiKeysFromHook, isLoading } = useApiKeys(projectId, {
    initialData: initialData?.apiKeysRaw,
  })
  const apiKeys =
    apiKeysFromHook?.length || initialData?.apiKeysRaw
      ? apiKeysFromHook
      : (initialData?.apiKeys ?? [])
  const showLoading = isLoading && apiKeys.length === 0 && !initialData

  const searchedApiKeys = apiKeys.filter((key) =>
    key.name.toLowerCase().includes(searchValue.toLowerCase()),
  )
  const filteredApiKeys = searchedApiKeys.filter(({ expire }) =>
    matchesKeyExpiration(expire, expiryFilter, currentTime),
  )
  const expiration = summarizeKeyExpirations(searchedApiKeys, currentTime)
  const numbers = new Intl.NumberFormat(language)

  const { project } = useProject(projectId)
  const { features } = useConsoleProfile()
  const { access } = useOrganizationScopes(project?.teamId)
  const noCreatePermission = !canCreateKey(access, features)

  // Clear selection when the user changes the list filters.
  useEffect(() => {
    setSelectedKeyId(null)
    setDeleteDialogOpen(false)
  }, [searchValue, expiryFilter, projectId])

  useEffect(() => {
    setExpiryFilter('all')
  }, [projectId])

  useEffect(() => {
    const interval = window.setInterval(
      () => setCurrentTime(Date.now()),
      30_000,
    )
    return () => window.clearInterval(interval)
  }, [])

  const handleSearchChange = (value: string) => {
    setSearchValue(value)
  }

  // Create mutation
  const createMutation = useCreateApiKey(projectId)

  // Update mutation
  const updateMutation = useUpdateApiKey(projectId)

  // Delete mutation
  const deleteMutation = useDeleteApiKey(projectId)

  const handleCreate = (data: {
    name: string
    scopes?: string[]
    expire?: string
  }) => {
    createMutation.mutate(data, {
      onSuccess: (createdKey) => {
        toast.success(t('API key created successfully'))
        if (createdKey?.secret) {
          setCreatedKeySecret(createdKey.secret)
          // Keep drawer open so user can copy the key
        } else {
          setCreateDrawerOpen(false)
        }
      },
      onError: (error: Error) => {
        toast.error(getErrorMessage(error) || t('Failed to create API key'))
      },
    })
  }

  const handleUpdate = (keyId: string) => {
    setSelectedKeyId(keyId)
    setUpdateDrawerOpen(true)
  }

  const handleUpdateSubmit = (data: {
    name: string
    scopes?: string[]
    expire?: string
  }) => {
    if (!selectedKeyId) return

    updateMutation.mutate(
      {
        keyId: selectedKeyId,
        ...data,
      },
      {
        onSuccess: () => {
          toast.success(t('API key updated successfully'))
          setUpdateDrawerOpen(false)
          setSelectedKeyId(null)
        },
        onError: (error: Error) => {
          toast.error(getErrorMessage(error) || t('Failed to update API key'))
        },
      },
    )
  }

  const handleDelete = (keyId: string) => {
    setSelectedKeyId(keyId)
    setDeleteDialogOpen(true)
  }

  const confirmDelete = () => {
    if (!selectedKeyId) return

    const keyId = selectedKeyId
    closeDialogBeforeOverlayUnmount(() => {
      setDeleteDialogOpen(false)
      setSelectedKeyId(null)
    })

    deleteMutation.mutate(keyId, {
      onSuccess: () => {
        toast.success(t('API key deleted successfully'))
      },
      onError: (error: Error) => {
        toast.error(getErrorMessage(error) || t('Failed to delete API key'))
      },
    })
  }

  const handleCopy = (text: string, field: string) => {
    navigator.clipboard.writeText(text)
    setCopiedField(field)
    setTimeout(() => setCopiedField(null), 2000)
  }

  const selectedKey = selectedKeyId
    ? apiKeys.find((key) => key.id === selectedKeyId)
    : null

  // Get the full key data for update (we need to fetch it from the API)
  const [updateKeyData, setUpdateKeyData] = useState<Models.Key | null>(null)

  useEffect(() => {
    if (updateDrawerOpen && selectedKeyId) {
      // Fetch the full key data for update
      const fetchKeyData = async () => {
        try {
          const response = await fetchApiKeys(projectId!)
          const key = response.keys.find(
            (k: Models.Key) => k.$id === selectedKeyId,
          )
          setUpdateKeyData(key || null)
        } catch (error) {
          console.error('Failed to fetch key data:', error)
          setUpdateKeyData(null)
        }
      }
      fetchKeyData()
    } else {
      setUpdateKeyData(null)
    }
  }, [updateDrawerOpen, selectedKeyId, projectId])

  return (
    <div className="flex flex-col">
      <ServiceHeader
        title={t('API keys')}
        searchPlaceholder={t('Search API keys...')}
        searchValue={searchValue}
        onSearchChange={handleSearchChange}
        createLabel={t('Create API key')}
        createAnalyticsAction="create-api-key"
        onCreate={() => setCreateDrawerOpen(true)}
        createDisabled={noCreatePermission}
        createDisabledTooltip={
          noCreatePermission
            ? t("You don't have permission to create API keys.")
            : undefined
        }
        showFilters={false}
        fullWidthBorder
        hideToolbar={!showLoading && apiKeys.length === 0}
      />

      <div className="mx-auto w-full max-w-7xl flex-1 px-4 pb-4 sm:px-6 sm:pb-6">
        {apiKeys.length > 0 && (
          <section
            aria-label={t('API key expiration')}
            className="@container mb-4 space-y-3 rounded-xl border border-border bg-card/50 p-3 sm:p-4"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="text-sm font-semibold">
                {t('API key expiration')}
              </h2>
              {expiration.nearest === null ? (
                <p className="text-xs text-muted-foreground">
                  {t('No upcoming expiration')}
                </p>
              ) : (
                <div className="flex flex-wrap items-baseline gap-x-2 text-xs">
                  <span className="text-muted-foreground">
                    {t('Next expiration')}
                  </span>
                  <DateTooltip
                    date={new Date(expiration.nearest)}
                    showFormattedDate
                  />
                </div>
              )}
            </div>
            <div
              role="group"
              aria-label={t('Filter by expiration')}
              className="grid grid-cols-2 gap-2 @[480px]:grid-cols-3 @[740px]:grid-cols-5"
            >
              {expiryFilters.map((filter) => (
                <Button
                  key={filter}
                  type="button"
                  variant={expiryFilter === filter ? 'secondary' : 'outline'}
                  className="h-auto min-h-10 min-w-0 justify-between gap-2 whitespace-normal px-2 text-start text-xs sm:px-3"
                  aria-pressed={expiryFilter === filter}
                  onClick={() => setExpiryFilter(filter)}
                >
                  <span className="min-w-0 break-words">
                    {t(expiryLabels[filter])}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {numbers.format(expiration.counts[filter])}
                  </span>
                </Button>
              ))}
            </div>
          </section>
        )}
        {showLoading ? (
          <div className="rounded-xl border border-border bg-card/50">
            <div className="divide-y divide-border">
              {Array.from({ length: 2 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-3 p-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <div className="h-4 w-4 shrink-0 animate-pulse rounded bg-muted" />
                      <div className="h-4 w-24 animate-pulse rounded bg-muted" />
                      <div className="h-4 w-16 animate-pulse rounded-full bg-muted" />
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-5 w-32 animate-pulse rounded bg-muted" />
                      <div className="h-3.5 w-3.5 animate-pulse rounded bg-muted" />
                      <div className="h-3.5 w-3.5 animate-pulse rounded bg-muted" />
                      <div className="ms-auto h-3 w-24 animate-pulse rounded bg-muted" />
                    </div>
                  </div>
                  <div className="h-6 w-6 shrink-0 animate-pulse rounded bg-muted" />
                </div>
              ))}
            </div>
          </div>
        ) : filteredApiKeys.length === 0 ? (
          apiKeys.length === 0 ? (
            <ApiKeysEmptyState
              onCreate={() => setCreateDrawerOpen(true)}
              createDisabled={noCreatePermission}
              createDisabledTooltip={t(
                "You don't have permission to create API keys.",
              )}
            />
          ) : expiryFilter !== 'all' && searchedApiKeys.length > 0 ? (
            <EmptyState
              icon={Key}
              variant="card"
              isEmpty={false}
              hasFilters
              title={t('No API keys match this expiration filter.')}
              description={t(
                'Choose a different expiration range or select all API keys.',
              )}
            />
          ) : (
            <EmptyState
              icon={Key}
              variant="card"
              isEmpty={false}
              hasFilters={true}
              title={t('No API keys match your search')}
              description={t('Try a different search term.')}
            />
          )
        ) : (
          <ApiKeysList
            apiKeys={filteredApiKeys}
            isLoading={false}
            onUpdate={handleUpdate}
            onDelete={handleDelete}
            onCopy={handleCopy}
            copiedField={copiedField}
            showActions={true}
            projectId={projectId}
          />
        )}
      </div>

      {/* Create Drawer */}
      <ApiKeyDrawer
        open={createDrawerOpen}
        onOpenChange={(open) => {
          setCreateDrawerOpen(open)
          if (!open) setCreatedKeySecret(null)
        }}
        onSubmit={handleCreate}
        isLoading={createMutation.isPending}
        createdKeySecret={createdKeySecret}
        onCopy={handleCopy}
        copiedField={copiedField}
      />

      {/* Update Drawer */}
      <ApiKeyDrawer
        open={updateDrawerOpen}
        onOpenChange={(open) => {
          setUpdateDrawerOpen(open)
          if (!open) {
            setSelectedKeyId(null)
            setUpdateKeyData(null)
          }
        }}
        onSubmit={handleUpdateSubmit}
        isLoading={updateMutation.isPending}
        apiKey={updateKeyData}
        onCopy={handleCopy}
        copiedField={copiedField}
      />

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="sm:max-w-md p-0">
          <DialogHeader className="px-6 pt-6 text-start">
            <DialogTitle>{t('Delete API key')}</DialogTitle>
            <DialogDescription className="text-[13px] mt-2">
              {t('Are you sure you want to delete')} "{selectedKey?.name}"?{' '}
              {t('This action cannot be undone.')}
            </DialogDescription>
          </DialogHeader>

          <div className="px-6 py-4 border-t border-border bg-muted/30 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              variant="outline"
              onClick={() => setDeleteDialogOpen(false)}
              disabled={deleteMutation.isPending}
            >
              {t('Cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={deleteMutation.isPending}
            >
              {t('Delete')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
