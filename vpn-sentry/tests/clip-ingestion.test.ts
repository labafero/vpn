import { beforeEach, expect, test, vi } from 'vitest'
import { createClipIngestionService, parseTwitchClipUrl } from '../server/utils/clip-ingestion'
import { FoundationError, toApiError } from '../server/utils/api-error'
import type { ClipAccess, ClipRepository } from '../server/utils/clip-repository'

let access: ClipAccess
let saved: Map<string, { id: string; state: string }>
let service: ReturnType<typeof createClipIngestionService>
let provider: string
let revokeDuringFetch: boolean
let localEvidence: unknown
let playableDuration: number
let clipVideo: string
let clipStart: number | null
let clipDuration: number
let captureMs: number
let stalePhrase: boolean
let vodCreations: number
let clipMetadataUnavailable: boolean
beforeEach(() => {
  access = {
    consentRevision: 'revision',
    connectionId: 'connection',
    broadcasterId: '123',
    scopes: ['channel:manage:clips', 'clips:edit'],
    credential: {} as never,
    connected: true,
    consent: {
      manualEnabled: true,
      consentVersion: 'clip-processing-v1',
      consentedAt: '2026-10-18T00:00:00Z',
      revokedAt: null,
      scheduledEnabled: false,
      scheduledConsentVersion: null,
      scheduledConsentedAt: null,
      scheduledRevokedAt: null,
      scheduledHistoryEnabled: false,
      scheduledHistoryConsentVersion: null,
      scheduledHistoryConsentedAt: null,
      scheduledHistoryRevokedAt: null
    }
  }
  saved = new Map()
  provider = '123'
  revokeDuringFetch = false
  localEvidence = null
  playableDuration = 110
  clipVideo = '100'
  clipStart = 84
  clipDuration = 16
  captureMs = Date.now() - 120000
  stalePhrase = false
  vodCreations = 0
  clipMetadataUnavailable = false
  const repo: ClipRepository = {
    existing: async (_owner, _channel, id) => {
      const row = saved.get(id)
      return row ? { ...row, duplicate: true } : null
    },
    read: async (owner, channel) =>
      owner === 'owner' && channel === 'channel' ? structuredClone(access) : null,
    setConsent: async (_owner, _channel, enabled) => {
      access.consent.manualEnabled = enabled
      return structuredClone(access)
    },
    setScheduledConsent: async (_owner, _channel, enabled) => {
      access.consent.scheduledEnabled = enabled
      access.consent.scheduledConsentVersion = enabled ? 'clip-scheduled-v2' : null
      return structuredClone(access)
    },
    setScheduledHistoryConsent: async (_owner, _channel, enabled) => {
      access.consent.scheduledHistoryEnabled = enabled
      access.consent.scheduledHistoryConsentVersion = enabled
        ? 'clip-history-v1'
        : access.consent.scheduledHistoryConsentVersion
      return structuredClone(access)
    },
    insert: async (_owner, _channel, metadata) => {
      if (!access.consent.manualEnabled) throw Object.assign(new Error(), { statusCode: 403 })
      const existing = saved.get(metadata.id)
      if (existing) return { ...existing, duplicate: true }
      const result = { id: 'submission', state: 'pending_captions' }
      saved.set(metadata.id, result)
      return { ...result, duplicate: false }
    },
    validateLocalEvidence: async () => {
      if (stalePhrase) throw new FoundationError(409)
      return structuredClone(access)
    },
    insertLocalEvidence: async (_owner, _channel, metadata, detections) => {
      if (!access.consent.manualEnabled) throw Object.assign(new Error(), { statusCode: 403 })
      localEvidence = { metadata, detections }
      return { id: 'local-submission', state: 'completed', duplicate: false }
    },
    list: async () => ({ items: [] })
  }
  service = createClipIngestionService(
    repo,
    async (id) => {
      if (clipMetadataUnavailable) throw new FoundationError(404)
      if (revokeDuringFetch) access.consent.manualEnabled = false
      return {
        id,
        broadcasterId: provider,
        creatorId: 'creator',
        title: 'Title',
        videoId: id === 'VodClip' ? clipVideo : '',
        vodOffset: id === 'VodClip' ? clipStart : null,
        createdAt: '2026-10-18T00:00:00Z',
        duration: id === 'VodClip' ? clipDuration : 60,
        language: 'pt',
        viewCount: 1
      }
    },
    async () => 'LiveClip',
    {
      async getLiveVod() {
        return {
          id: '100',
          streamStartedAtMs: Date.parse(timestampedTrigger().segmentCapturedAt) - 100000,
          duration: playableDuration
        }
      },
      async createVodClip(_access: ClipAccess, clip: unknown) {
        vodCreations++
        expect(clip).toMatchObject({ vodId: '100', endOffset: 102, duration: 17 })
        return 'VodClip'
      }
    }
  )
})
test.each([
  'https://clips.twitch.tv/Valid-Id_123?foo=1#fragment',
  'https://clips.twitch.tv/Valid-Id_123?encoded=%2F#fragment',
  'https://www.twitch.tv/streamer/clip/Valid-Id_123',
  'https://twitch.tv/streamer/clip/Valid-Id_123'
])('canonicalizes %s without fetching it', (url) => {
  expect(parseTwitchClipUrl(url)).toEqual({
    id: 'Valid-Id_123',
    canonicalUrl: 'https://clips.twitch.tv/Valid-Id_123'
  })
})
test.each([
  'http://clips.twitch.tv/Id',
  'https://clips.twitch.tv:443/Id',
  'https://evil@clips.twitch.tv/Id',
  'https://clips.twitch.tv.evil/Id',
  'https://clips.twitch.tv/%49d',
  'https://clips.twitch.tv/Id/extra',
  'https://clips.twitch.tv/a/../Id',
  'https://twitch.tv/user/clip/Id/',
  'https://clips.twitch.tv/Id\\evil'
])('rejects ambiguous URL %s', (url) => {
  expect(() => parseTwitchClipUrl(url)).toThrow()
})
test.each(['other', ''])('refuses caller %s without writing', async (owner) => {
  await expect(
    service.submit(owner, 'channel', { url: 'https://clips.twitch.tv/Id' })
  ).rejects.toMatchObject({ statusCode: 403 })
  expect(saved.size).toBe(0)
})
test.each(['consent', 'scope', 'connection', 'broadcaster'])(
  'refuses missing %s without writing',
  async (kind) => {
    if (kind === 'consent') access.consent.manualEnabled = false
    if (kind === 'scope') access.scopes = []
    if (kind === 'connection') access.connected = false
    if (kind === 'broadcaster') provider = 'other'
    await expect(
      service.submit('owner', 'channel', { url: 'https://clips.twitch.tv/Id' })
    ).rejects.toMatchObject({ statusCode: 403 })
    expect(saved.size).toBe(0)
  }
)
test('duplicate clip returns existing submission without restarting it', async () => {
  const first = await service.submit('owner', 'channel', { url: 'https://clips.twitch.tv/Id' })
  saved.set('Id', { id: first.id, state: 'completed' })
  expect(
    await service.submit('owner', 'channel', { url: 'https://twitch.tv/user/clip/Id?x=1' })
  ).toEqual({ id: first.id, state: 'completed', duplicate: true })
})
test('revocation during Helix request prevents persistence', async () => {
  revokeDuringFetch = true
  await expect(
    service.submit('owner', 'channel', { url: 'https://clips.twitch.tv/Id' })
  ).rejects.toMatchObject({ statusCode: 403 })
  expect(saved.size).toBe(0)
})
test('activation requires explicit separate consent and strict payloads', async () => {
  await expect(
    service.setConsent('owner', 'channel', { manualEnabled: true })
  ).rejects.toMatchObject({ statusCode: 400 })
  await expect(
    service.submit('owner', 'channel', { url: 'https://clips.twitch.tv/Id', owner_id: 'other' })
  ).rejects.toMatchObject({ statusCode: 400 })
})

test('revocation body rejects contradictory consent fields', async () => {
  await expect(
    service.setConsent('owner', 'channel', { manualEnabled: false, consentAccepted: true })
  ).rejects.toMatchObject({ statusCode: 400 })
})

test('duplicate URL is available even when the source clip has disappeared', async () => {
  await service.submit('owner', 'channel', { url: 'https://clips.twitch.tv/Id' })
  provider = 'unavailable'
  expect(
    await service.submit('owner', 'channel', { url: 'https://clips.twitch.tv/Id' })
  ).toMatchObject({ id: 'submission', duplicate: true })
})

test('clip history is available independently of clip intake', async () => {
  await expect(service.list('owner', 'channel')).resolves.toEqual({ items: [] })
})

test('local trigger creates a Twitch clip and persists local evidence without transcription', async () => {
  const result = await service.createFromLive('owner', 'channel', {
    segmentDurationSeconds: 8,
    detections: [
      {
        phraseId: '8e2e2c1a-c198-4a6c-829c-2e63753186c1',
        phraseVersion: 2,
        segmentStartSeconds: 3,
        segmentEndSeconds: 5
      }
    ]
  })
  expect(result).toEqual({ id: 'local-submission', state: 'completed', duplicate: false })
  expect(localEvidence).toMatchObject({
    metadata: { id: 'LiveClip', broadcasterId: '123' },
    detections: [
      {
        phraseId: '8e2e2c1a-c198-4a6c-829c-2e63753186c1',
        phraseVersion: 2,
        startMs: expect.any(Number),
        endMs: expect.any(Number)
      }
    ]
  })
  const detection = (localEvidence as { detections: { startMs: number; endMs: number }[] })
    .detections[0]!
  expect(detection.startMs).toBeGreaterThan(49900)
  expect(detection.startMs).toBeLessThanOrEqual(50000)
  expect(detection.endMs).toBeGreaterThan(51900)
  expect(detection.endMs).toBeLessThanOrEqual(52000)
})

test('recent timestamped local trigger creates a live clip and keeps its phrase time', async () => {
  captureMs = Date.now() - 8000
  await expect(
    service.createFromLive('owner', 'channel', timestampedTrigger())
  ).resolves.toMatchObject({ id: 'local-submission' })
  expect(vodCreations).toBe(0)
  expect(localEvidence).toMatchObject({
    metadata: { id: 'LiveClip', broadcasterId: '123' },
    detections: [
      {
        phraseId: '8e2e2c1a-c198-4a6c-829c-2e63753186c1',
        startMs: expect.any(Number),
        endMs: expect.any(Number)
      }
    ]
  })
  const detection = (localEvidence as { detections: { startMs: number; endMs: number }[] })
    .detections[0]!
  expect(detection.startMs).toBeGreaterThan(40000)
  expect(detection.endMs).toBeGreaterThan(detection.startMs)
  expect(detection.endMs).toBeLessThan(50000)
})

test('local trigger validates consent and phrase timing before clip creation', async () => {
  await expect(
    service.createFromLive('owner', 'channel', { detections: [] })
  ).rejects.toMatchObject({
    statusCode: 400
  })
  access.consent.manualEnabled = false
  await expect(
    service.createFromLive('owner', 'channel', {
      segmentDurationSeconds: 8,
      detections: [
        {
          phraseId: '8e2e2c1a-c198-4a6c-829c-2e63753186c1',
          phraseVersion: 2,
          segmentStartSeconds: 1,
          segmentEndSeconds: 2
        }
      ]
    })
  ).rejects.toMatchObject({ statusCode: 403 })
})

test('local trigger without the live clip scope fails before contacting Twitch', async () => {
  access.scopes = ['channel:manage:clips']
  await expect(
    service.createFromLive('owner', 'channel', {
      segmentDurationSeconds: 8,
      detections: [
        {
          phraseId: '8e2e2c1a-c198-4a6c-829c-2e63753186c1',
          phraseVersion: 2,
          segmentStartSeconds: 3,
          segmentEndSeconds: 5
        }
      ]
    })
  ).rejects.toMatchObject({ statusCode: 403, code: 'CLIP_CREATE_PERMISSION_REQUIRED' })
  expect(localEvidence).toBeNull()
})

test('waits the Twitch documented 60 seconds before timing out metadata', async () => {
  vi.useFakeTimers()
  try {
    clipMetadataUnavailable = true
    const request = service.createFromLive('owner', 'channel', {
      segmentDurationSeconds: 8,
      detections: [
        {
          phraseId: '8e2e2c1a-c198-4a6c-829c-2e63753186c1',
          phraseVersion: 2,
          segmentStartSeconds: 3,
          segmentEndSeconds: 5
        }
      ]
    })
    const rejection = expect(request).rejects.toMatchObject({
      statusCode: 503,
      code: 'CLIP_METADATA_TIMEOUT'
    })
    await vi.advanceTimersByTimeAsync(60000)
    await rejection
  } finally {
    vi.useRealTimers()
  }
})

function timestampedTrigger() {
  return {
    segmentCapturedAt: new Date(captureMs).toISOString(),
    segmentDurationSeconds: 8,
    detections: [
      {
        phraseId: '8e2e2c1a-c198-4a6c-829c-2e63753186c1',
        phraseVersion: 2,
        segmentStartSeconds: 3,
        segmentEndSeconds: 5
      }
    ]
  }
}

test('timestamped local trigger saves evidence relative to the start reported by Get Clips', async () => {
  await expect(
    service.createFromLive('owner', 'channel', timestampedTrigger())
  ).resolves.toMatchObject({ id: 'local-submission' })
  expect(localEvidence).toMatchObject({
    metadata: { id: 'VodClip', videoId: '100', vodOffset: 84 },
    detections: [{ startMs: 11000, endMs: 13000 }]
  })
})

test('unavailable VOD range produces an explicit error without saving live clip evidence', async () => {
  playableDuration = 98
  await expect(
    service.createFromLive('owner', 'channel', timestampedTrigger())
  ).rejects.toMatchObject({ statusCode: 503, code: 'CLIP_VOD_RANGE_UNAVAILABLE' })
  expect(localEvidence).toBeNull()
  expect(vodCreations).toBe(0)
})

test('a clip reported on a different VOD leaves no evidence', async () => {
  clipVideo = '200'
  await expect(
    service.createFromLive('owner', 'channel', timestampedTrigger())
  ).rejects.toMatchObject({ statusCode: 503, code: 'CLIP_VOD_METADATA_MISMATCH' })
  expect(localEvidence).toBeNull()
})

test.each([null, '2026-02-30T12:00:00Z', '2026-10-18T00:00:00+01:00'])(
  'timestamped local trigger rejects invalid capture time %s',
  async (segmentCapturedAt) => {
    await expect(
      service.createFromLive('owner', 'channel', { ...timestampedTrigger(), segmentCapturedAt })
    ).rejects.toMatchObject({ statusCode: 400 })
  }
)

test('a stale trigger phrase never creates a VOD clip', async () => {
  stalePhrase = true
  await expect(
    service.createFromLive('owner', 'channel', timestampedTrigger())
  ).rejects.toMatchObject({ statusCode: 409 })
  expect(vodCreations).toBe(0)
  expect(localEvidence).toBeNull()
})

test('published clip without VOD coordinates keeps its archive link and inferred evidence timing', async () => {
  clipVideo = ''
  clipStart = null
  clipDuration = 16.2
  await expect(
    service.createFromLive('owner', 'channel', timestampedTrigger())
  ).resolves.toMatchObject({ id: 'local-submission' })
  expect(localEvidence).toMatchObject({
    metadata: { id: 'VodClip', videoId: '100', vodOffset: 86 },
    detections: [{ startMs: 9200, endMs: 11200 }]
  })
})

test('VOD availability errors preserve the stable code and message in HTTP responses', () => {
  expect(toApiError(new FoundationError(503, 'CLIP_VOD_RANGE_UNAVAILABLE'), 'request')).toEqual({
    code: 'CLIP_VOD_RANGE_UNAVAILABLE',
    message: 'O trecho solicitado ainda não está disponível no VOD da Twitch.',
    requestId: 'request'
  })
})
