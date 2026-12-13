import { FoundationError } from './api-error'
import type { ClipAccess } from './clip-repository'
import { decryptTokens } from './token-crypto'

export const TWITCH_LIVE_CLIP_DURATION_SECONDS = 60

export type ClipMetadata = {
  id: string
  broadcasterId: string
  creatorId: string
  title: string
  videoId: string
  vodOffset: number | null
  createdAt: string
  duration: number
  language: string
  viewCount: number
}

export type LiveVod = { id: string; streamStartedAtMs: number; duration: number }
export type VodClipRange = { vodId: string; endOffset: number; duration: number; title: string }

function parseClip(r: Record<string, unknown>): ClipMetadata {
  if (
    typeof r.id !== 'string' ||
    !/^[A-Za-z0-9_-]{1,100}$/.test(r.id) ||
    typeof r.broadcaster_id !== 'string' ||
    !/^\d+$/.test(r.broadcaster_id) ||
    typeof r.creator_id !== 'string' ||
    !/^\d+$/.test(r.creator_id) ||
    typeof r.title !== 'string' ||
    r.title.length > 10000 ||
    typeof r.video_id !== 'string' ||
    !/^\d*$/.test(r.video_id) ||
    typeof r.created_at !== 'string' ||
    !Number.isFinite(Date.parse(r.created_at)) ||
    typeof r.duration !== 'number' ||
    !Number.isFinite(r.duration) ||
    r.duration < 0 ||
    r.duration >= 100000 ||
    typeof r.language !== 'string' ||
    r.language.length < 2 ||
    r.language.length > 12 ||
    !Number.isSafeInteger(r.view_count) ||
    (r.view_count as number) < 0 ||
    !(
      r.vod_offset === null ||
      (Number.isSafeInteger(r.vod_offset) &&
        (r.vod_offset as number) >= 0 &&
        (r.vod_offset as number) <= 2147483647)
    )
  )
    throw new FoundationError(503)
  return {
    id: r.id,
    broadcasterId: r.broadcaster_id,
    creatorId: r.creator_id,
    title: r.title,
    videoId: r.video_id,
    vodOffset: r.vod_offset as number | null,
    createdAt: r.created_at,
    duration: r.duration,
    language: r.language,
    viewCount: r.view_count as number
  }
}

export function createTwitchClipsGateway(
  config: { clientId: string; encryptionKey: string; keyVersion: string },
  fetcher = fetch
) {
  async function request(path: string, access: ClipAccess, method = 'GET') {
    if (!access.credential || !config.clientId) throw new FoundationError(503)
    const token = decryptTokens(
      access.credential,
      config.encryptionKey,
      config.keyVersion
    ).accessToken
    let response: Response
    try {
      response = await fetcher(`https://api.twitch.tv/helix/${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Client-Id': config.clientId },
        signal: AbortSignal.timeout(10000),
        redirect: 'error'
      })
    } catch (error) {
      if (error instanceof FoundationError) throw error
      throw new FoundationError(503, undefined, {
        provider: 'twitch',
        providerType: 'network',
        diagnosticCode: 'twitch_network_error'
      })
    }

    const providerRequestId = response.headers.get('x-request-id')
    const diagnostics = {
      provider: 'twitch' as const,
      providerType: 'http' as const,
      providerStatus: response.status,
      ...(providerRequestId ? { providerRequestId } : {}),
      diagnosticCode: `twitch_http_${response.status}`
    }

    if (response.status === 404) throw new FoundationError(404, undefined, diagnostics)
    if (response.status === 401 || response.status === 403)
      throw new FoundationError(403, undefined, diagnostics)
    if (!response.ok) throw new FoundationError(503, undefined, diagnostics)

    let body: unknown
    try {
      body = await response.json()
    } catch {
      throw new FoundationError(503, undefined, {
        ...diagnostics,
        providerType: 'invalid_response',
        diagnosticCode: 'twitch_invalid_json'
      })
    }
    if (!body || typeof body !== 'object' || !Array.isArray((body as { data?: unknown }).data))
      throw new FoundationError(503, undefined, {
        ...diagnostics,
        providerType: 'invalid_response',
        diagnosticCode: 'twitch_invalid_response_shape'
      })
    return body as { data: unknown[]; pagination?: { cursor?: unknown } }
  }
  async function createClip(path: string, access: ClipAccess) {
    const body = await request(path, access, 'POST')
    const id = (body.data[0] as { id?: unknown } | undefined)?.id
    if (body.data.length !== 1 || typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(id))
      throw new FoundationError(503)
    return id
  }
  return {
    async getLiveVod(access: ClipAccess): Promise<LiveVod> {
      const streams = await request(
        `streams?user_id=${encodeURIComponent(access.broadcasterId)}`,
        access
      )
      if (!streams.data.length) throw new FoundationError(503, 'CLIP_LIVE_UNAVAILABLE')
      const stream = streams.data[0] as Record<string, unknown> | null
      const startedAt = typeof stream?.started_at === 'string' ? Date.parse(stream.started_at) : NaN
      if (
        streams.data.length !== 1 ||
        typeof stream?.id !== 'string' ||
        !/^\d+$/.test(stream.id) ||
        stream.user_id !== access.broadcasterId ||
        stream.type !== 'live' ||
        !Number.isFinite(startedAt)
      )
        throw new FoundationError(503)

      const videos = await request(
        `videos?user_id=${encodeURIComponent(access.broadcasterId)}&type=archive&first=100`,
        access
      )
      const activeVod = videos.data.find(
        (video) =>
          video &&
          typeof video === 'object' &&
          (video as Record<string, unknown>).type === 'archive' &&
          (video as Record<string, unknown>).user_id === access.broadcasterId &&
          (video as Record<string, unknown>).stream_id === stream.id &&
          typeof (video as Record<string, unknown>).id === 'string' &&
          /^\d+$/.test((video as Record<string, unknown>).id as string)
      ) as Record<string, unknown> | undefined
      if (!activeVod) throw new FoundationError(503, 'CLIP_VOD_UNAVAILABLE')

      return {
        id: activeVod.id as string,
        streamStartedAtMs: startedAt,
        duration: Math.floor((Date.now() - startedAt) / 1000)
      }
    },
    async createVodClip(access: ClipAccess, range: VodClipRange) {
      if (!access.credential || !access.scopes.includes('channel:manage:clips'))
        throw new FoundationError(403)
      const params = new URLSearchParams({
        editor_id: access.broadcasterId,
        broadcaster_id: access.broadcasterId,
        vod_id: range.vodId,
        vod_offset: String(range.endOffset),
        duration: String(range.duration),
        title: range.title
      })
      try {
        return await createClip(`videos/clips?${params}`, access)
      } catch (error) {
        if (
          error instanceof FoundationError &&
          (error.statusCode === 404 || error.diagnostics.providerStatus === 400)
        )
          throw new FoundationError(503, 'CLIP_VOD_UNAVAILABLE', error.diagnostics)
        throw error
      }
    },
    async createLiveClip(access: ClipAccess): Promise<string> {
      if (!access.credential || !config.clientId) throw new FoundationError(503)
      if (!access.scopes.includes('clips:edit'))
        throw new FoundationError(403, 'CLIP_CREATE_PERMISSION_REQUIRED')
      const params = new URLSearchParams({
        broadcaster_id: access.broadcasterId,
        duration: String(TWITCH_LIVE_CLIP_DURATION_SECONDS)
      })
      try {
        return await createClip(`clips?${params.toString()}`, access)
      } catch (error) {
        if (
          error instanceof FoundationError &&
          (error.statusCode === 404 || error.diagnostics.providerStatus === 400)
        )
          throw new FoundationError(503, 'CLIP_LIVE_UNAVAILABLE', error.diagnostics)
        throw error
      }
    },
    async getById(id: string, access: ClipAccess): Promise<ClipMetadata> {
      const body = await request(`clips?id=${encodeURIComponent(id)}`, access)
      if (body.data.length === 0) throw new FoundationError(404)
      if (body.data.length !== 1 || !body.data[0] || typeof body.data[0] !== 'object')
        throw new FoundationError(503)
      const clip = parseClip(body.data[0] as Record<string, unknown>)
      if (clip.id !== id) throw new FoundationError(503)
      return clip
    },
    async listByBroadcaster(input: {
      access: ClipAccess
      startedAt: string
      endedAt: string
      after?: string | null
    }): Promise<{ items: ClipMetadata[]; cursor: string | null }> {
      const started = Date.parse(input.startedAt)
      const ended = Date.parse(input.endedAt)
      if (!Number.isFinite(started) || !Number.isFinite(ended) || ended <= started)
        throw new FoundationError(400)
      const params = new URLSearchParams({
        broadcaster_id: input.access.broadcasterId,
        first: '100',
        started_at: new Date(started).toISOString(),
        ended_at: new Date(ended).toISOString()
      })
      if (input.after) params.set('after', input.after)
      const body = await request(`clips?${params.toString()}`, input.access)
      const items = body.data.map((row) => {
        if (!row || typeof row !== 'object') throw new FoundationError(503)
        const clip = parseClip(row as Record<string, unknown>)
        if (clip.broadcasterId !== input.access.broadcasterId) throw new FoundationError(503)
        return clip
      })
      const cursor = body.pagination?.cursor
      if (cursor !== undefined && typeof cursor !== 'string') throw new FoundationError(503)
      return { items, cursor: (cursor as string | undefined) ?? null }
    },
    async getBroadcasterCreatedAt(access: ClipAccess): Promise<string> {
      const body = await request(`users?id=${encodeURIComponent(access.broadcasterId)}`, access)
      const user = body.data[0]
      const createdAt =
        user && typeof user === 'object' ? (user as Record<string, unknown>).created_at : null
      if (
        body.data.length !== 1 ||
        !user ||
        typeof user !== 'object' ||
        (user as Record<string, unknown>).id !== access.broadcasterId ||
        typeof createdAt !== 'string' ||
        !Number.isFinite(Date.parse(createdAt))
      )
        throw new FoundationError(503)
      return createdAt as string
    }
  }
}
