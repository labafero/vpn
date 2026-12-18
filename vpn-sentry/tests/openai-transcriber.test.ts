import { expect, test, vi } from 'vitest'
import { createOpenAiTranscriber } from '../server/utils/openai-transcriber'

test('uses the current OpenAI transcription model and normalizes timed segments', async () => {
  const fetcher = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    const form = init?.body as FormData
    expect(init?.headers).toEqual({ Authorization: 'Bearer sk-user-key' })
    expect(form.get('model')).toBe('whisper-1')
    expect(form.get('response_format')).toBe('verbose_json')
    expect(form.get('timestamp_granularities[]')).toBe('segment')
    expect(form.get('language')).toBe('pt')
    expect(form.get('file')).toBeInstanceOf(Blob)
    expect(form.get('file')).toMatchObject({ type: 'audio/mpeg', name: 'clip.mp3' })
    return Response.json({
      segments: [
        { start: 0.25, end: 1.2, text: 'Você é um inútil.' },
        { start: 1.2, end: 2.4, text: 'cala a boca' }
      ]
    })
  })
  const transcribe = createOpenAiTranscriber(fetcher as typeof fetch)
  await expect(transcribe(new Uint8Array([1, 2, 3]), 'sk-user-key')).resolves.toEqual([
    { startMs: 250, endMs: 1200, text: 'Você é um inútil.' },
    { startMs: 1200, endMs: 2400, text: 'cala a boca' }
  ])
})

test('does not call OpenAI when the user has no key', async () => {
  const fetcher = vi.fn()
  const transcribe = createOpenAiTranscriber(fetcher as typeof fetch)
  await expect(transcribe(new Uint8Array([1]), '')).rejects.toMatchObject({
    code: 'provider_error'
  })
  expect(fetcher).not.toHaveBeenCalled()
})

test('classifies exhausted OpenAI credits without logging the provider message or secret key', async () => {
  const events: unknown[] = []
  const fetcher = vi.fn(async () =>
    Response.json(
      {
        error: {
          type: 'insufficient_quota',
          code: 'credit_balance_exhausted',
          message: 'private provider detail'
        }
      },
      { status: 429, headers: { 'x-request-id': 'req-safe-id' } }
    )
  )
  const transcribe = createOpenAiTranscriber(fetcher as typeof fetch, (event) => events.push(event))

  await expect(
    transcribe(new Uint8Array([1, 2, 3]), 'sk-do-not-log', {
      submissionId: 'submission-safe-id',
      clipId: 'clip-safe-id'
    })
  ).rejects.toMatchObject({
    code: 'quota_exceeded',
    retryable: false
  })
  expect(events).toContainEqual(
    expect.objectContaining({
      stage: 'openai_transcription',
      outcome: 'failed',
      httpStatus: 429,
      providerCode: 'credit_balance_exhausted',
      providerRequestId: 'req-safe-id',
      submissionId: 'submission-safe-id',
      clipId: 'clip-safe-id'
    })
  )
  expect(JSON.stringify(events)).not.toContain('sk-do-not-log')
  expect(JSON.stringify(events)).not.toContain('private provider detail')
})

test('keeps OpenAI rate limit responses retryable', async () => {
  const fetcher = vi.fn(async () =>
    Response.json(
      { error: { type: 'rate_limit_error', code: 'rate_limit_exceeded', message: 'try later' } },
      { status: 429 }
    )
  )
  const transcribe = createOpenAiTranscriber(fetcher as typeof fetch, () => {})

  await expect(transcribe(new Uint8Array([1]), 'sk-key')).rejects.toMatchObject({
    code: 'provider_error',
    retryable: true
  })
})
