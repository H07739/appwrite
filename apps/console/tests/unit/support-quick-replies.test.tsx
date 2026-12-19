import { afterAll, afterEach, expect, test } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'

const ownsDom = !GlobalRegistrator.isRegistered
if (ownsDom) GlobalRegistrator.register({ url: 'https://console.example.test' })
const { cleanup, fireEvent, render, within } = await import(
  '@testing-library/react'
)
const { QuickReplies } = await import('@/components/pages/support/QuickReplies')
afterEach(() => {
  cleanup()
  localStorage.clear()
})
afterAll(async () => {
  if (ownsDom) await GlobalRegistrator.unregister()
})

test('agents can compose, insert and delete scoped replies without sending', async () => {
  const inserts: string[] = []
  function replies(identity: string) {
    return render(
      <QuickReplies
        projectId="project"
        identity={identity}
        agent="Lina"
        customer="Adam"
        disabled={false}
        text="Draft"
        onInsert={(msg) => inserts.push(msg)}
      />,
    )
  }
  const first = replies('one')
  fireEvent.click(first.getByText('Quick replies'))
  const dialog = within(await first.findByRole('dialog'))
  fireEvent.click(dialog.getByText('New reply'))
  fireEvent.input(dialog.getByLabelText('Reply title'), {
    target: { value: 'Greeting' },
  })
  fireEvent.input(dialog.getByLabelText('Reply text'), {
    target: { value: 'Hi {{customer}}, this is {{agent}}.' },
  })
  fireEvent.click(dialog.getByText('Save reply'))
  expect(inserts).toEqual([])
  fireEvent.click(await dialog.findByText('Insert reply'))
  expect(inserts).toEqual(['Draft\nHi Adam, this is Lina.'])
  first.unmount()
  const other = replies('two')
  fireEvent.click(other.getByText('Quick replies'))
  expect(await other.findByText('No saved replies to show.')).toBeTruthy()
  other.unmount()
  const reopened = replies('one')
  fireEvent.click(reopened.getByText('Quick replies'))
  const reloaded = within(await reopened.findByRole('dialog'))
  expect(reloaded.getByText('Greeting')).toBeTruthy()
  fireEvent.click(reloaded.getByText('Delete'))
  fireEvent.click(reloaded.getByText('Confirm reply deletion'))
  expect(await reloaded.findByText('No saved replies to show.')).toBeTruthy()
  expect(inserts.length).toBe(1)
})
