import { afterAll, afterEach, expect, spyOn, test } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import type { Operation } from '@/components/pages/projects/$projectId/external-services/Contracts'

const ownsDom = !GlobalRegistrator.isRegistered
if (ownsDom) GlobalRegistrator.register({ url: 'https://console.example.test' })
const { sdk } = await import('@/lib/appwrite/sdk')
const { QueryClient, QueryClientProvider } = await import(
  '@tanstack/react-query'
)
const { cleanup, fireEvent, render, waitFor, within } = await import(
  '@testing-library/react'
)
const { findAirportLookupOperation } = await import(
  '@/components/pages/projects/$projectId/external-services/AirportTestPicker'
)
const { ContractProviders } = await import(
  '@/components/pages/projects/$projectId/external-services/ContractProviders'
)
const { SectionOperationTest } = await import(
  '@/components/pages/projects/$projectId/playground/SectionOperationTest'
)
afterEach(() => cleanup())
afterAll(async () => {
  if (ownsDom) await GlobalRegistrator.unregister()
})

const flights: Operation = {
  id: 'flight-search',
  name: 'search-flights',
  inputSchema: {
    type: 'object',
    properties: {
      tripType: { type: 'string', enum: ['one_way'], default: 'one_way' },
      segments: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            origin: { type: 'string', title: 'From' },
            destination: { type: 'string', title: 'To', default: 'IST' },
          },
          required: ['origin', 'destination'],
        },
      },
    },
    required: ['segments', 'tripType'],
  },
  resultSchema: {},
}
const airports = {
  id: 'airport-search',
  name: 'search-airports',
  inputSchema: {
    type: 'object' as const,
    properties: { query: { type: 'string' as const } },
    required: ['query'],
  },
  resultSchema: {
    properties: { iataCode: { type: 'string', title: 'Airport code' } },
  },
}

function renderProvider(
  environment: 'test' | 'production',
  includeAirports = true,
) {
  const calls: [string, string, object][] = []
  const operations = includeAirports ? [flights, airports] : [flights]
  const bindings = Object.fromEntries(
    operations.map(({ id }) => [id, 'fn-' + id]),
  )
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <ContractProviders
        projectId="test-project"
        operations={operations}
        providers={[{ id: 'provider-a', name: 'Travel provider', bindings }]}
        environment={environment}
        execute={async (provider, operation, input) => {
          calls.push([provider, operation, input])
          return {
            data: [
              {
                iataCode: 'BGW',
                name: 'Baghdad International',
                city: 'Baghdad',
              },
              { iataCode: 'BGW', name: 'Duplicate' },
              { iataCode: 'bad code', name: 'Invalid row' },
            ],
          }
        }}
        save={async () => {}}
        remove={async () => {}}
        setEnabled={async () => {}}
        metricsKey={['test-metrics']}
        readMetrics={async () => ({
          requests: 0,
          succeeded: 0,
          failed: 0,
          averageMs: 0,
          minMs: 0,
          maxMs: 0,
          recent: [],
        })}
      />
    </QueryClientProvider>,
  )
  fireEvent.click(view.getByRole('button', { name: 'Test provider operation' }))
  fireEvent.change(view.getByRole('combobox', { name: 'Operation to test' }), {
    target: { value: flights.id },
  })
  return { view, calls }
}

test('only exposes a compatible search-airports operation', () => {
  expect(findAirportLookupOperation([airports])).toBe(airports)
  expect(
    findAirportLookupOperation([{ ...airports, name: 'other' }]),
  ).toBeUndefined()
  expect(
    findAirportLookupOperation([
      {
        ...airports,
        inputSchema: {
          ...airports.inputSchema,
          required: ['query', 'country'],
        },
      },
    ]),
  ).toBeUndefined()
  expect(
    findAirportLookupOperation([
      {
        ...airports,
        resultSchema: { properties: { iataCode: { type: 'number' } } },
      },
    ]),
  ).toBeUndefined()
})

test('looks up the same Test provider only after submit and updates the chosen field', async () => {
  const { view, calls } = renderProvider('test')
  const from = view.getByRole('textbox', { name: 'From' }) as HTMLInputElement
  const to = view.getByRole('textbox', { name: 'To' }) as HTMLInputElement
  fireEvent.click(view.getByRole('button', { name: 'Find departure airport' }))
  const dialog = view.getByRole('dialog', { name: 'Find departure airport' })
  fireEvent.input(
    within(dialog).getByRole('textbox', { name: 'City or airport code' }),
    { target: { value: ' Baghdad ' } },
  )
  expect(calls).toEqual([])

  fireEvent.submit(
    within(dialog)
      .getByRole('button', { name: 'Search airports' })
      .closest('form')!,
  )
  const option = await within(dialog).findByRole('button', {
    name: /BGW.*Baghdad International/,
  })
  expect(calls).toEqual([['provider-a', airports.id, { query: 'Baghdad' }]])
  expect(within(dialog).getAllByRole('button', { name: /BGW/ })).toHaveLength(1)
  fireEvent.click(option)

  await waitFor(() => expect(view.queryByRole('dialog')).toBeNull())
  expect(from.value).toBe('BGW')
  expect(to.value).toBe('IST')
})

test('keeps manual fields in Production and when no lookup operation exists', () => {
  for (const [environment, includeAirports] of [
    ['production', true],
    ['test', false],
  ] as const) {
    const { view, calls } = renderProvider(environment, includeAirports)
    expect(
      view.queryByRole('button', { name: 'Find departure airport' }),
    ).toBeNull()
    expect(view.getByRole('textbox', { name: 'From' })).toBeDefined()
    expect(calls).toEqual([])
    view.unmount()
  }
})

test('Playground invokes the selected provider on the sibling Test route', async () => {
  const projectId = 'airport-lookup-playground'
  const { client } = sdk.forProject(projectId).project
  const call = spyOn(client, 'call').mockResolvedValue({
    data: [{ iataCode: 'BGW', name: 'Baghdad International' }],
  })
  try {
    const view = render(
      <QueryClientProvider client={new QueryClient()}>
        <SectionOperationTest
          projectId={projectId}
          path="/external-service-sections/section/contracts/contract/operations/flight-search/test"
          providers={[
            { id: 'first', name: 'First' },
            { id: 'second', name: 'Second' },
          ]}
          flightSearch
          inputSchema={flights.inputSchema}
          resultSchema={flights.resultSchema}
          airportLookup={{
            sectionId: 'section',
            contractId: 'contract',
            operationId: 'airport-search',
          }}
        />
      </QueryClientProvider>,
    )
    fireEvent.change(view.getByRole('combobox', { name: 'Provider to test' }), {
      target: { value: 'second' },
    })
    fireEvent.click(view.getByRole('button', { name: 'Find arrival airport' }))
    const dialog = view.getByRole('dialog', { name: 'Find arrival airport' })
    fireEvent.input(
      within(dialog).getByRole('textbox', { name: 'City or airport code' }),
      { target: { value: 'BG' } },
    )
    expect(call).toHaveBeenCalledTimes(0)
    fireEvent.submit(
      within(dialog)
        .getByRole('button', { name: 'Search airports' })
        .closest('form')!,
    )
    await within(dialog).findByRole('button', { name: /BGW/ })
    expect(call).toHaveBeenCalledTimes(1)
    expect(call.mock.calls[0]?.[0]).toBe('post')
    expect(call.mock.calls[0]?.[1].pathname).toEndWith(
      '/external-service-sections/section/contracts/contract/operations/airport-search/test',
    )
    expect(call.mock.calls[0]?.[3]).toEqual({
      providerId: 'second',
      input: { query: 'BG' },
    })
  } finally {
    call.mockRestore()
  }
})
