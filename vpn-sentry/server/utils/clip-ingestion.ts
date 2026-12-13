import { FoundationError } from './api-error'
import type { ClipAccess, ClipRepository } from './clip-repository'
import { TWITCH_LIVE_CLIP_DURATION_SECONDS } from './twitch-clips'
import type { ClipMetadata, createTwitchClipsGateway } from './twitch-clips'

const TWITCH_LIVE_CLIP_FUTURE_SECONDS = 5
const TWITCH_LIVE_CLIP_SAFETY_SECONDS = 10
// The live API publishes a clip ending about five seconds after the request.
// Keep ten seconds of margin inside Twitch's 60-second maximum duration.
const TWITCH_LIVE_CLIP_MAX_DETECTION_AGE_MS =
  (TWITCH_LIVE_CLIP_DURATION_SECONDS -
    TWITCH_LIVE_CLIP_FUTURE_SECONDS -
    TWITCH_LIVE_CLIP_SAFETY_SECONDS) *
  1000

function clipConsentResponse(access: ClipAccess) {
  const connectedWithCredential = access.connected && Boolean(access.credential)
  return {
    ...access.consent,
    canDownload: connectedWithCredential && access.scopes.includes('channel:manage:clips'),
    canCreate: connectedWithCredential && access.scopes.includes('clips:edit')
  }
}

export function parseTwitchClipUrl(input: unknown) {
  if (typeof input !== 'string' || input.length > 2048 || /[\\\s]/.test(input))
    throw new FoundationError(400)
  // Match the original string: URL normalization must not hide ports or dot segments.
  const match =
    /^https:\/\/(?:clips\.twitch\.tv\/([A-Za-z0-9_-]{1,100})|(?:www\.)?twitch\.tv\/[A-Za-z0-9_]{1,25}\/clip\/([A-Za-z0-9_-]{1,100}))(?:[?#].*)?$/.exec(
      input
    )
  if (!match) throw new FoundationError(400)
  const id = (match[1] ?? match[2])!
  return { id, canonicalUrl: `https://clips.twitch.tv/${id}` }
}
export function requireClipAccess(
  access: ClipAccess | null,
  consent = true
): asserts access is ClipAccess {
  if (
    !access ||
    !access.connected ||
    !access.credential ||
    !access.scopes.includes('channel:manage:clips') ||
    (consent && (!access.consent.manualEnabled || access.consent.revokedAt))
  )
    throw new FoundationError(403)
}
export type LocalClipMode = 'live' | 'vod'

export function requireClipProcessingConsent(
  access: ClipAccess | null
): asserts access is ClipAccess {
  if (
    !access ||
    !access.connected ||
    !access.credential ||
    !access.consent.manualEnabled ||
    access.consent.revokedAt
  )
    throw new FoundationError(403)
}

export function requireLocalClipAccess(
  access: ClipAccess | null,
  mode: LocalClipMode
): asserts access is ClipAccess {
  requireClipProcessingConsent(access)
  const scope = mode === 'live' ? 'clips:edit' : 'channel:manage:clips'
  if (!access.scopes.includes(scope))
    throw mode === 'live'
      ? new FoundationError(403, 'CLIP_CREATE_PERMISSION_REQUIRED')
      : new FoundationError(403, 'CLIP_VOD_PERMISSION_REQUIRED')
}
export function requireScheduledClipAccess(
  access: ClipAccess | null
): asserts access is ClipAccess {
  if (
    !access ||
    !access.connected ||
    !access.credential ||
    Date.parse(access.credential.expiresAt) <= Date.now() ||
    !access.scopes.includes('channel:manage:clips') ||
    !access.consent.scheduledEnabled ||
    access.consent.scheduledConsentVersion !== 'clip-scheduled-v2' ||
    access.consent.scheduledRevokedAt
  )
    throw new FoundationError(403)
}
function strictBody(body: unknown, keys: string[]): asserts body is Record<string, unknown> {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !keys.includes(key))
  )
    throw new FoundationError(400)
}
function parseSegmentCapturedAt(input: unknown): number {
  if (
    typeof input !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|\+00:00)$/.test(input)
  )
    throw new FoundationError(400)
  const timestampMs = Date.parse(input)
  // Date.parse normalizes some invalid calendar dates, such as February 30.
  if (
    !Number.isFinite(timestampMs) ||
    new Date(timestampMs).toISOString().slice(0, 19) !== input.slice(0, 19) ||
    timestampMs > Date.now() + 5000
  )
    throw new FoundationError(400)
  return timestampMs
}

export async function trackClipTriggerStage<T>(
  stage: string,
  operation: () => Promise<T>
): Promise<T> {
  const startedAt = Date.now()
  console.info('clip_trigger_stage_started', { stage })
  try {
    const result = await operation()
    console.info('clip_trigger_stage_completed', { stage, durationMs: Date.now() - startedAt })
    return result
  } catch (error) {
    console.error('clip_trigger_stage_failed', {
      stage,
      durationMs: Date.now() - startedAt,
      ...(error instanceof FoundationError
        ? {
            statusCode: error.statusCode,
            code: error.code,
            ...error.diagnostics
          }
        : { errorType: error instanceof Error ? error.name : 'unknown' })
    })
    throw error
  }
}

export function createClipIngestionService(
  repository: ClipRepository,
  fetchClip: (id: string, access: ClipAccess) => Promise<ClipMetadata>,
  createLiveClip?: (access: ClipAccess) => Promise<string>,
  vodGateway?: Pick<ReturnType<typeof createTwitchClipsGateway>, 'getLiveVod' | 'createVodClip'>
) {
  async function waitForClip(id: string, access: ClipAccess) {
    const deadline = Date.now() + 60000
    while (true) {
      try {
        const metadata = await fetchClip(id, access)
        if (metadata.broadcasterId !== access.broadcasterId) throw new FoundationError(403)
        return metadata
      } catch (error) {
        if (!(error instanceof FoundationError) || error.statusCode !== 404) throw error
        if (Date.now() >= deadline) throw new FoundationError(503, 'CLIP_METADATA_TIMEOUT')
        await new Promise((resolve) => setTimeout(resolve, 1000))
      }
    }
  }

  const clipStates = [
    'pending_metadata',
    'pending_captions',
    'waiting_capacity',
    'needs_trigger_phrases',
    'needs_openai_key',
    'processing',
    'completed',
    'no_match',
    'source_unavailable',
    'failed_retryable',
    'failed_terminal',
    'cancelled_consent'
  ]
  return {
    async list(
      owner: string,
      channel: string,
      filters: { cursor?: string | null; state?: string; captureMode?: string; title?: string } = {}
    ) {
      if (filters.state && !clipStates.includes(filters.state)) throw new FoundationError(400)
      if (filters.captureMode && !['manual', 'scheduled'].includes(filters.captureMode))
        throw new FoundationError(400)
      if (filters.title !== undefined && filters.title.length > 200) throw new FoundationError(400)
      return repository.list(owner, channel, filters)
    },
    async detail(owner: string, channel: string, submissionId: string) {
      if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(submissionId))
        throw new FoundationError(400)
      return repository.detail(owner, channel, submissionId)
    },
    async setEvidenceApproval(owner: string, channel: string, submissionId: string, body: unknown) {
      strictBody(body, ['approved'])
      if (typeof body.approved !== 'boolean') throw new FoundationError(400)
      if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(submissionId))
        throw new FoundationError(400)
      return repository.setEvidenceApproval(owner, channel, submissionId, body.approved)
    },
    async getConsent(owner: string, channel: string) {
      const access = await repository.read(owner, channel)
      if (!access) throw new FoundationError(403)
      return clipConsentResponse(access)
    },
    async setConsent(owner: string, channel: string, body: unknown) {
      strictBody(body, [
        'manualEnabled',
        'consentVersion',
        'consentAccepted',
        'scheduledEnabled',
        'scheduledConsentVersion',
        'scheduledConsentAccepted',
        'scheduledHistoryEnabled',
        'scheduledHistoryConsentVersion',
        'scheduledHistoryConsentAccepted'
      ])
      const scheduled = 'scheduledEnabled' in body
      const history = 'scheduledHistoryEnabled' in body
      if (history) {
        if (
          Object.keys(body).some(
            (key) =>
              ![
                'scheduledHistoryEnabled',
                'scheduledHistoryConsentVersion',
                'scheduledHistoryConsentAccepted'
              ].includes(key)
          )
        )
          throw new FoundationError(400)
        if (
          typeof body.scheduledHistoryEnabled !== 'boolean' ||
          (body.scheduledHistoryEnabled &&
            (body.scheduledHistoryConsentVersion !== 'clip-history-v1' ||
              body.scheduledHistoryConsentAccepted !== true)) ||
          (!body.scheduledHistoryEnabled &&
            Object.keys(body).some((key) => key !== 'scheduledHistoryEnabled'))
        )
          throw new FoundationError(400)
        const access = await repository.setScheduledHistoryConsent(
          owner,
          channel,
          body.scheduledHistoryEnabled
        )
        return clipConsentResponse(access)
      }
      if (
        scheduled &&
        Object.keys(body).some(
          (key) =>
            !['scheduledEnabled', 'scheduledConsentVersion', 'scheduledConsentAccepted'].includes(
              key
            )
        )
      )
        throw new FoundationError(400)
      if (
        !scheduled &&
        Object.keys(body).some(
          (key) => !['manualEnabled', 'consentVersion', 'consentAccepted'].includes(key)
        )
      )
        throw new FoundationError(400)
      if (scheduled) {
        if (typeof body.scheduledEnabled !== 'boolean') throw new FoundationError(400)
        if (
          body.scheduledEnabled &&
          (body.scheduledConsentVersion !== 'clip-scheduled-v2' ||
            body.scheduledConsentAccepted !== true)
        )
          throw new FoundationError(400)
        if (!body.scheduledEnabled && Object.keys(body).some((key) => key !== 'scheduledEnabled'))
          throw new FoundationError(400)
      } else {
        if (
          typeof body.manualEnabled !== 'boolean' ||
          (body.manualEnabled &&
            (body.consentVersion !== 'clip-processing-v1' || body.consentAccepted !== true))
        )
          throw new FoundationError(400)
        if (!body.manualEnabled && Object.keys(body).some((key) => key !== 'manualEnabled'))
          throw new FoundationError(400)
      }
      const access = scheduled
        ? await repository.setScheduledConsent(owner, channel, body.scheduledEnabled as boolean)
        : await repository.setConsent(owner, channel, body.manualEnabled as boolean)
      return clipConsentResponse(access)
    },
    async submit(owner: string, channel: string, body: unknown) {
      strictBody(body, ['url'])
      const clip = parseTwitchClipUrl(body.url)
      const access = await repository.read(owner, channel)
      requireClipAccess(access)
      const existing = await repository.existing(owner, channel, clip.id)
      if (existing) return existing
      const metadata = await fetchClip(clip.id, access)
      if (metadata.id !== clip.id || metadata.broadcasterId !== access.broadcasterId)
        throw new FoundationError(403)
      return repository.insert(owner, channel, metadata, access)
    },
    async createFromLive(owner: string, channel: string, body: unknown) {
      strictBody(body, ['detections', 'segmentDurationSeconds', 'segmentCapturedAt'])
      const capturedAtMs =
        'segmentCapturedAt' in body ? parseSegmentCapturedAt(body.segmentCapturedAt) : null
      if (
        !Array.isArray(body.detections) ||
        body.detections.length < 1 ||
        body.detections.length > 10 ||
        typeof body.segmentDurationSeconds !== 'number' ||
        !Number.isFinite(body.segmentDurationSeconds) ||
        body.segmentDurationSeconds < 2 ||
        body.segmentDurationSeconds > 30
      )
        throw new FoundationError(400)
      const segmentDurationSeconds = body.segmentDurationSeconds as number
      const detections = body.detections.map((item) => {
        if (
          !item ||
          typeof item !== 'object' ||
          Array.isArray(item) ||
          Object.keys(item).some(
            (key) =>
              !['phraseId', 'phraseVersion', 'segmentStartSeconds', 'segmentEndSeconds'].includes(
                key
              )
          ) ||
          typeof item.phraseId !== 'string' ||
          !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(item.phraseId) ||
          !Number.isSafeInteger(item.phraseVersion) ||
          (item.phraseVersion as number) < 1 ||
          typeof item.segmentStartSeconds !== 'number' ||
          typeof item.segmentEndSeconds !== 'number' ||
          !Number.isFinite(item.segmentStartSeconds) ||
          !Number.isFinite(item.segmentEndSeconds) ||
          item.segmentStartSeconds < 0 ||
          item.segmentEndSeconds < item.segmentStartSeconds ||
          item.segmentEndSeconds > segmentDurationSeconds
        )
          throw new FoundationError(400)
        return {
          phraseId: item.phraseId,
          phraseVersion: item.phraseVersion as number,
          segmentStartSeconds: item.segmentStartSeconds,
          segmentEndSeconds: item.segmentEndSeconds
        }
      })
      const access = await trackClipTriggerStage('read_access', () =>
        repository.read(owner, channel)
      )
      const authorizedAccess = await trackClipTriggerStage('validate_access', async () => {
        requireClipProcessingConsent(access)
        return access
      })
      const segmentStartAtMs = (capturedAtMs ?? Date.now()) - segmentDurationSeconds * 1000
      const earliestDetectionAtMs =
        segmentStartAtMs + Math.min(...detections.map((item) => item.segmentStartSeconds * 1000))
      const oldestDetectionAgeMs = Math.max(0, Date.now() - earliestDetectionAtMs)
      const mode: LocalClipMode =
        capturedAtMs === null ||
        (oldestDetectionAgeMs <= TWITCH_LIVE_CLIP_MAX_DETECTION_AGE_MS &&
          authorizedAccess.scopes.includes('clips:edit'))
          ? 'live'
          : 'vod'

      requireLocalClipAccess(authorizedAccess, mode)
      if (mode === 'vod') {
        if (!vodGateway) throw new FoundationError(503)
        const vod = await trackClipTriggerStage('get_live_vod', () =>
          vodGateway.getLiveVod(authorizedAccess)
        )
        if (capturedAtMs === null) throw new FoundationError(400)
        const segmentStart = (capturedAtMs - vod.streamStartedAtMs) / 1000 - segmentDurationSeconds
        const earliest =
          segmentStart + Math.min(...detections.map((item) => item.segmentStartSeconds))
        const latest = segmentStart + Math.max(...detections.map((item) => item.segmentEndSeconds))
        if (earliest < 0) throw new FoundationError(400)

        const endOffset = Math.max(5, Math.ceil(latest + 5))
        const startOffset = Math.max(0, Math.floor(earliest - 10), endOffset - 60)
        if (endOffset > vod.duration) throw new FoundationError(503, 'CLIP_VOD_RANGE_UNAVAILABLE')
        const currentAccess = await trackClipTriggerStage('validate_local_evidence', () =>
          repository.validateLocalEvidence(owner, channel, detections, authorizedAccess, mode)
        )
        const clipId = await trackClipTriggerStage('create_vod_clip', () =>
          vodGateway.createVodClip(currentAccess, {
            vodId: vod.id,
            endOffset,
            duration: endOffset - startOffset,
            title: 'Clip VPN'
          })
        )
        const metadata = await trackClipTriggerStage('wait_for_clip_metadata', () =>
          waitForClip(clipId, currentAccess)
        )
        // Get Clips reports the start offset, whereas Create Clip From VOD takes the end.
        const actualStart = metadata.vodOffset ?? endOffset - metadata.duration
        if (
          (metadata.videoId && metadata.videoId !== vod.id) ||
          metadata.duration < 5 ||
          metadata.duration > 60 ||
          Math.abs(actualStart - startOffset) > 3 ||
          Math.abs(actualStart + metadata.duration - endOffset) > 3 ||
          actualStart < 0 ||
          earliest < actualStart ||
          latest > actualStart + metadata.duration
        )
          throw new FoundationError(503, 'CLIP_VOD_METADATA_MISMATCH')
        return trackClipTriggerStage('persist_clip_evidence', () =>
          repository.insertLocalEvidence(
            owner,
            channel,
            {
              ...metadata,
              videoId: metadata.videoId || vod.id,
              vodOffset: Math.round(actualStart)
            },
            detections.map((detection) => ({
              phraseId: detection.phraseId,
              phraseVersion: detection.phraseVersion,
              startMs: Math.round(
                (segmentStart + detection.segmentStartSeconds - actualStart) * 1000
              ),
              endMs: Math.round((segmentStart + detection.segmentEndSeconds - actualStart) * 1000)
            })),
            currentAccess,
            mode
          )
        )
      }
      if (!createLiveClip) throw new FoundationError(503)
      const currentAccess = await trackClipTriggerStage('validate_local_evidence', () =>
        repository.validateLocalEvidence(owner, channel, detections, authorizedAccess, mode)
      )
      const clipRequestedAtMs = Date.now()
      const clipId = await trackClipTriggerStage('create_live_clip', () =>
        createLiveClip(currentAccess)
      )
      const metadata = await trackClipTriggerStage('wait_for_clip_metadata', () =>
        waitForClip(clipId, currentAccess)
      )
      const publishedAfterCallMs = TWITCH_LIVE_CLIP_FUTURE_SECONDS * 1000
      const clipEndMs = Math.max(0, metadata.duration * 1000 - publishedAfterCallMs)
      const mapped = detections.map((detection) => {
        const phraseStartAtMs = segmentStartAtMs + detection.segmentStartSeconds * 1000
        const phraseEndAtMs = segmentStartAtMs + detection.segmentEndSeconds * 1000
        const ageAtPhraseStartMs = Math.max(0, clipRequestedAtMs - phraseStartAtMs)
        const ageAtPhraseEndMs = Math.max(0, clipRequestedAtMs - phraseEndAtMs)
        const startMs = clipEndMs - ageAtPhraseStartMs
        const endMs = clipEndMs - ageAtPhraseEndMs
        if (startMs < 0 || endMs < startMs || endMs > metadata.duration * 1000)
          throw new FoundationError(503, 'CLIP_LIVE_RANGE_UNAVAILABLE')
        return {
          phraseId: detection.phraseId,
          phraseVersion: detection.phraseVersion,
          startMs: Math.round(startMs),
          endMs: Math.round(endMs)
        }
      })
      return trackClipTriggerStage('persist_clip_evidence', () =>
        repository.insertLocalEvidence(owner, channel, metadata, mapped, currentAccess, mode)
      )
    }
  }
}
