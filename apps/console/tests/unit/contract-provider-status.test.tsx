import { afterAll, afterEach, expect, test } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { useState } from 'react'
import type { Operation } from '@/components/pages/projects/$projectId/external-services/Contracts'
import type { ContractProvider } from '@/components/pages/projects/$projectId/external-services/ContractProviders'

GlobalRegistrator.register({ url: 'https://console.example.test' })
await import('@/lib/appwrite/sdk')
const { QueryClient, QueryClientProvider } = await import(
  '@tanstack/react-query'
)
const { cleanup, fireEvent, render, waitFor } = await import(
  '@testing-library/react'
)
const { ContractProviders } = await import(
  '@/components/pages/projects/$projectId/external-services/ContractProviders'
)

afterEach(() => cleanup())
afterAll(async () => GlobalRegistrator.unregister())

test('pausing a provider disables testing and preserves access to performance', async () => {
  const operation: Operation = {
    id: 'list',
    name: 'List',
    inputSchema: { type: 'object' },
    resultSchema: {},
  }
  const changes: [string, boolean][] = []

  function ProviderPanel() {
    const [provider, setProvider] = useState<ContractProvider>({
      id: 'provider1',
      name: 'Tour provider',
      bindings: { list: 'fn1' },
    })

    return (
      <ContractProviders
        projectId="project1"
        operations={[operation]}
        providers={[provider]}
        environment="test"
        execute={async () => ({ data: [] })}
        save={async () => {}}
        remove={async () => {}}
        setEnabled={async (id, enabled) => {
          changes.push([id, enabled])
          setProvider((previous) => ({ ...previous, enabled }))
        }}
        readMetrics={async () => ({
          requests: 3,
          succeeded: 3,
          failed: 0,
          averageMs: 10,
          minMs: 10,
          maxMs: 10,
          recent: [],
        })}
        metricsKey={['contract-provider-metrics']}
      />
    )
  }

  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <ProviderPanel />
    </QueryClientProvider>,
  )
  const testProvider = () =>
    view.getByRole('button', {
      name: 'Test provider operation',
    }) as HTMLButtonElement

  expect(view.getByText('Active')).toBeTruthy()
  expect(testProvider().disabled).toBe(false)
  fireEvent.click(testProvider())
  expect(view.getByLabelText('Operation to test')).toBeTruthy()
  fireEvent.click(view.getByRole('button', { name: 'Pause provider' }))

  await waitFor(() => expect(view.getByText('Paused')).toBeTruthy())
  expect(testProvider().disabled).toBe(true)
  expect(view.queryByLabelText('Operation to test')).toBeNull()

  fireEvent.click(view.getByRole('button', { name: 'Provider performance' }))
  expect(view.getByLabelText('Operation to analyze')).toBeTruthy()
  fireEvent.click(view.getByRole('button', { name: 'Resume provider' }))

  await waitFor(() => expect(testProvider().disabled).toBe(false))
  expect(view.getByText('Active')).toBeTruthy()
  expect(view.getByLabelText('Operation to analyze')).toBeTruthy()
  expect(changes).toEqual([
    ['provider1', false],
    ['provider1', true],
  ])
})

test('metrics filters keep lifetime totals and reset when changing operation', async () => {
  const { ContractProviderMetrics } = await import(
    '@/components/pages/projects/$projectId/external-services/ContractProviderMetrics'
  )
  const operations: Operation[] = ['lookup', 'details'].map((id) => ({
    id,
    name: id,
    inputSchema: { type: 'object' },
    resultSchema: {},
  }))
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <ContractProviderMetrics
        queryKey={['metrics', 'project', 'provider']}
        operations={operations}
        read={async (operation) => ({
          requests: 20,
          succeeded: 15,
          failed: 5,
          averageMs: 50,
          minMs: 5,
          maxMs: 100,
          recent: [true, false].map((success) => ({
            at: '2026-12-18T10:00:00.000Z',
            durationMs: 10,
            totalMs: 20,
            success,
            itemCount: success ? 2 : null,
            errorCode: success ? null : 'timeout',
            statusCode: success ? 200 : null,
            functionId: 'example',
            correlationId: operation + (success ? '-ok' : '-timeout'),
          })),
        })}
      />
    </QueryClientProvider>,
  )
  await waitFor(() => expect(view.getByText('lookup-ok')).toBeTruthy())
  fireEvent.click(view.getByLabelText('Show failures only'))
  expect(view.queryByText('lookup-ok')).toBeNull()
  expect(view.getByText('Provider timed out')).toBeTruthy()
  const search = view.getByLabelText('Search by correlation ID')
  fireEvent.input(search, { target: { value: ' missing ' } })
  expect(view.getByText('No matching runs in the recent history.')).toBeTruthy()
  expect(view.getByText('75%')).toBeTruthy()
  fireEvent.input(search, { target: { value: 'TIMEOUT' } })
  expect(view.getByText('lookup-timeout')).toBeTruthy()
  fireEvent.change(view.getByLabelText('Operation to analyze'), {
    target: { value: 'details' },
  })
  await waitFor(() => expect(view.getByText('details-ok')).toBeTruthy())
  expect(view.getByText('details-timeout')).toBeTruthy()
  expect(view.queryByText('lookup-timeout')).toBeNull()
})
