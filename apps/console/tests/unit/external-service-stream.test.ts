import { expect, test } from 'bun:test'
import { readExternalServiceTest } from '@/components/pages/projects/$projectId/external-services/external-service-stream'

function ndjson(chunks: string[]) {
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) {
          controller.enqueue(new TextEncoder().encode(chunk))
        }
        controller.close()
      },
    }),
    { headers: { 'content-type': 'application/x-ndjson; charset=UTF-8' } },
  )
}

test('reads split records and shows earlier provider rows before the final response', async () => {
  const rows: string[][] = []
  const response = ndjson([
    '{"type":"started","totalProviders":2,"filtered":false}\n{"type":"pro',
    'vider","provider":2,"data":[{"id":"fast"}]}\n',
    '{"type":"provider_error","provider":1}\n',
    '{"type":"complete","status":"partial","failedProviders":1,"data":[{"id":"fast"}]}\n',
  ])
  const result = await readExternalServiceTest(response, (progress) => {
    rows.push(progress.data.map((item) => String(item.id)))
  })

  expect(rows).toEqual([[], ['fast'], ['fast']])
  expect(result.status).toBe('partial')
  expect(result.failedProviders).toBe(1)
})

test('treats a stream without a completion record as interrupted', async () => {
  await expect(
    readExternalServiceTest(
      ndjson(['{"type":"started","totalProviders":1,"filtered":true}\n']),
      () => undefined,
    ),
  ).rejects.toThrow()
})

test('reads contract results and the terminal done event', async () => {
  const events = [
    { type: 'started', totalProviders: 2, filtered: false },
    {
      type: 'provider_result',
      providerId: 'fast',
      latencyMs: 3,
      normalizedData: [{ id: 'offer' }],
    },
    { type: 'provider_error', providerId: 'slow', code: 'timeout' },
    {
      type: 'done',
      status: 'partial',
      failedProviders: 1,
      data: [{ id: 'offer' }],
    },
  ]
  const response = new Response(
    events.map((event) => JSON.stringify(event)).join('\n') + '\n',
    {
      headers: { 'content-type': 'application/x-ndjson' },
    },
  )
  const progress: number[] = []
  const result = await readExternalServiceTest(response, ({ finished }) =>
    progress.push(finished),
  )
  expect(progress).toEqual([0, 1, 2])
  expect(result).toMatchObject({
    status: 'partial',
    failedProviders: 1,
    data: [{ id: 'offer' }],
  })
})
