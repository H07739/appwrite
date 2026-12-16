import type { TestResponse } from './ExternalServiceTestResult'

type StreamEvent =
  | { type: 'started'; totalProviders: number; filtered: boolean }
  | { type: 'provider'; provider: number; data?: TestResponse['data'] }
  | { type: 'provider_result'; normalizedData: TestResponse['data'] }
  | { type: 'provider_error'; provider?: number; providerId?: string }
  | (TestResponse & {
      type: 'complete' | 'done'
      status: 'complete' | 'partial' | 'failed'
      failedProviders: number
      message?: string
    })

export type TestStreamProgress = {
  total: number
  finished: number
  failed: number
  filtered: boolean
  data: TestResponse['data']
}

export async function readExternalServiceTest(
  response: Response,
  onProgress?: (progress: TestStreamProgress) => void,
): Promise<TestResponse> {
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new Error(
      typeof error?.message === 'string' ? error.message : undefined,
    )
  }
  if (
    !response.headers.get('content-type')?.startsWith('application/x-ndjson')
  ) {
    return response.json()
  }

  const reader = response.body?.getReader()
  if (!reader) throw new Error()
  const decoder = new TextDecoder()
  let buffered = ''
  let progress: TestStreamProgress | undefined

  try {
    for (;;) {
      const { done, value } = await reader.read()
      buffered += decoder.decode(value, { stream: !done })
      const lines = buffered.split('\n')
      buffered = done ? '' : (lines.pop() ?? '')
      for (const line of lines) {
        if (line.trim() === '') continue
        const event: StreamEvent = JSON.parse(line)
        switch (event.type) {
          case 'started':
            progress = {
              total: event.totalProviders,
              finished: 0,
              failed: 0,
              filtered: event.filtered,
              data: [],
            }
            break
          case 'provider':
          case 'provider_result': {
            if (!progress) throw new Error()
            const batch =
              event.type === 'provider_result'
                ? event.normalizedData
                : event.data
            progress = {
              ...progress,
              finished: progress.finished + 1,
              data: batch ? [...progress.data, ...batch] : progress.data,
            }
            break
          }
          case 'provider_error':
            if (!progress) throw new Error()
            progress = {
              ...progress,
              finished: progress.finished + 1,
              failed: progress.failed + 1,
            }
            break
          case 'complete':
          case 'done':
            return {
              data: event.data,
              metrics: event.metrics,
              status: event.status,
              failedProviders: event.failedProviders,
            }
        }
        if (progress) onProgress?.(progress)
      }
      if (done) throw new Error()
    }
  } finally {
    void reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}
