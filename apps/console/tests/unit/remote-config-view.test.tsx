import { afterAll, afterEach, expect, spyOn, test } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { sdk } from '@/lib/appwrite/sdk'
import {
  validateConfigValue,
  validConfigKey,
} from '@/components/pages/projects/$projectId/remote-config/values'

GlobalRegistrator.register({ url: 'https://console.example.test' })
const { QueryClient, QueryClientProvider } = await import(
  '@tanstack/react-query'
)
const { cleanup, fireEvent, render, within } = await import(
  '@testing-library/react'
)
const { View } = await import(
  '@/components/pages/projects/$projectId/remote-config/View'
)

afterEach(() => cleanup())
afterAll(async () => GlobalRegistrator.unregister())

test('keeps wire values typed and validates UTF-8 size and key format', () => {
  expect(validConfigKey('Banner_2')).toBe(true)
  expect(validConfigKey('2Banner')).toBe(false)
  expect(validateConfigValue('boolean', 'false')).toBeUndefined()
  expect(validateConfigValue('boolean', '"false"')).toBe('boolean')
  expect(validateConfigValue('number', '1e-3')).toBeUndefined()
  expect(validateConfigValue('number', '1e400')).toBe('number')
  expect(validateConfigValue('number', '+1')).toBe('number')
  expect(validateConfigValue('json', '{"flag":false}')).toBeUndefined()
  expect(validateConfigValue('json', 'null')).toBeUndefined()
  expect(validateConfigValue('json', '1e400')).toBe('json')
  expect(validateConfigValue('json', '[]'.repeat(40))).toBe('json')
  expect(validateConfigValue('string', 'أ'.repeat(2048))).toBeUndefined()
  expect(validateConfigValue('string', 'أ'.repeat(2049))).toBe('tooLarge')
})

test('a signed-in app entry starts disabled and requires an explicit edit to enable it', async () => {
  type Entry = {
    key: string
    type: string
    value: string
    enabled: boolean
    revision: number
  }
  let entries: Entry[] = []
  const writes: Array<{ method: string; body: unknown }> = []
  const origin = 'https://backend.example.test/v1'
  const call = async (
    method: string,
    _url: URL,
    _headers: object,
    body: Entry,
  ) => {
    if (method === 'get') return { entries }
    writes.push({ method, body })
    if (method === 'post') {
      const entry = { ...body, revision: 1 }
      entries = [entry]
      return entry
    }
    if (method === 'delete') {
      entries = []
      return undefined
    }
    const entry = {
      ...entries[0]!,
      ...body,
      revision: entries[0]!.revision + 1,
    }
    entries = [entry]
    return entry
  }
  const spy = spyOn(sdk, 'forProject').mockImplementation(
    () =>
      ({
        project: { client: { config: { endpoint: origin }, call } },
      }) as unknown as ReturnType<typeof sdk.forProject>,
  )
  try {
    const page = render(
      <QueryClientProvider client={new QueryClient()}>
        <View projectId="project1" />
      </QueryClientProvider>,
    )
    await page.findByText('No matching config entries.')
    fireEvent.click(page.getByRole('button', { name: 'Add config entry' }))
    const add = await page.findByRole('dialog', { name: 'Add config entry' })
    expect(within(add).queryByRole('checkbox')).toBeNull()
    fireEvent.input(within(add).getByLabelText('Config key'), {
      target: { value: 'FeatureFlag' },
    })
    fireEvent.change(within(add).getByLabelText('Type'), {
      target: { value: 'boolean' },
    })
    fireEvent.click(within(add).getByRole('button', { name: 'Save' }))
    await page.findByText('FeatureFlag')
    await page.findByText('Disabled')
    expect(writes).toEqual([
      {
        method: 'post',
        body: {
          key: 'FeatureFlag',
          type: 'boolean',
          value: 'false',
          enabled: false,
        },
      },
    ])

    fireEvent.click(page.getByRole('button', { name: 'Edit' }))
    const edit = await page.findByRole('dialog', { name: 'Edit config entry' })
    fireEvent.click(within(edit).getByRole('checkbox'))
    fireEvent.click(within(edit).getByRole('button', { name: 'Save' }))
    await page.findByText('Enabled')
    expect(writes[1]).toEqual({
      method: 'put',
      body: { revision: 1, type: 'boolean', value: 'false', enabled: true },
    })

    fireEvent.click(page.getByRole('button', { name: 'Delete' }))
    const confirmation = await page.findByRole('alertdialog', {
      name: 'Delete config entry',
    })
    fireEvent.click(
      within(confirmation).getByRole('button', { name: 'Delete config entry' }),
    )
    await page.findByText('No matching config entries.')
    expect(writes[2]).toEqual({ method: 'delete', body: { revision: 2 } })
  } finally {
    spy.mockRestore()
  }
})
