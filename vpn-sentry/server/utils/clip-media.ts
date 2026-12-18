import { mkdtemp, rm, open } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { decryptTokens } from './token-crypto'
import { ClipProcessingFailure, type ClipProcessingJob } from './clip-processing'
import { logClipStage, type ClipStageEvent } from './clip-logging'

const TWITCH_CLIP_DOWNLOAD_HOSTS = new Set([
  'production.assets.clips.twitchcdn.net',
  'd1ndex63qxojbr.cloudfront.net'
])

function providerRequestId(response: Response) {
  const value = response.headers.get('x-request-id')
  return value && /^[\w.-]{1,128}$/.test(value) ? value : undefined
}

// Video is streamed to private temporary storage. Only the extracted audio goes to OpenAI.
const MAX_VIDEO_BYTES = 128 * 1024 * 1024

async function saveVideo(response: Response, path: string) {
  const tooLarge = () =>
    new ClipProcessingFailure('invalid_media', false, {
      diagnosticCode: 'twitch_cdn_media_too_large'
    })
  if (!response.body)
    throw new ClipProcessingFailure('invalid_media', false, { diagnosticCode: 'twitch_cdn_empty' })
  if (Number(response.headers.get('content-length')) > MAX_VIDEO_BYTES) {
    await response.body.cancel().catch(() => {})
    throw tooLarge()
  }
  const file = await open(path, 'wx+', 0o600)
  const reader = response.body.getReader()
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_VIDEO_BYTES) throw tooLarge()
      await file.writeFile(value)
    }
    const header = Buffer.alloc(12)
    // Read from the beginning after the stream, even when the header spans chunks.
    await file.read(header, 0, 12, 0)
    if (total < 12 || header.toString('ascii', 4, 8) !== 'ftyp')
      throw new ClipProcessingFailure('invalid_media', false, {
        diagnosticCode: total ? 'twitch_cdn_invalid_mp4' : 'twitch_cdn_empty'
      })
  } finally {
    await reader.cancel().catch(() => {})
    await file.close()
  }
}

export function createTwitchClipDownloader(
  config: {
    clientId: string
    encryptionKey: string
    keyVersion: string
    debug?: boolean
    logEvent?: (event: ClipStageEvent) => void
  },
  fetcher: typeof fetch = fetch
) {
  const debug = config.debug ?? process.env.NUXT_CLIP_DEBUG === 'true'
  const logEvent = config.logEvent ?? logClipStage
  const logDiagnostic = (event: ClipStageEvent) => {
    if (debug) logEvent(event)
  }

  return async (job: ClipProcessingJob) => {
    if (
      !config.clientId ||
      !job.credential.scopes?.includes('channel:manage:clips') ||
      Date.parse(job.credential.expiresAt) <= Date.now()
    )
      throw new ClipProcessingFailure('clip_unavailable', false, {
        diagnosticCode: 'twitch_download_precondition_failed'
      })
    let accessToken: string
    try {
      accessToken = decryptTokens(
        job.credential,
        config.encryptionKey,
        config.keyVersion
      ).accessToken
    } catch {
      throw new ClipProcessingFailure('provider_error', false, {
        diagnosticCode: 'twitch_token_decryption_failed'
      })
    }

    const query = new URLSearchParams({
      broadcaster_id: job.broadcasterId,
      editor_id: job.broadcasterId,
      clip_id: job.clipId
    })
    let metadataResponse: Response
    try {
      metadataResponse = await fetcher(`https://api.twitch.tv/helix/clips/downloads?${query}`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Client-Id': config.clientId
        },
        signal: AbortSignal.timeout(15_000),
        redirect: 'error'
      })
    } catch {
      throw new ClipProcessingFailure('provider_error', true, {
        diagnosticCode: 'twitch_download_metadata_network_error'
      })
    }
    if (!metadataResponse.ok) {
      throw new ClipProcessingFailure(
        metadataResponse.status === 404 ? 'clip_unavailable' : 'provider_error',
        metadataResponse.status >= 500,
        {
          httpStatus: metadataResponse.status,
          providerRequestId: providerRequestId(metadataResponse),
          diagnosticCode: 'twitch_download_metadata_http_error'
        }
      )
    }

    let payload: unknown
    try {
      payload = await metadataResponse.json()
    } catch {
      throw new ClipProcessingFailure('provider_error', true, {
        httpStatus: metadataResponse.status,
        providerRequestId: providerRequestId(metadataResponse),
        diagnosticCode: 'twitch_download_metadata_invalid_json'
      })
    }
    const data = (payload as { data?: unknown })?.data
    if (!Array.isArray(data) || data.length !== 1 || data[0]?.clip_id !== job.clipId) {
      throw new ClipProcessingFailure('clip_unavailable', false, {
        httpStatus: metadataResponse.status,
        providerRequestId: providerRequestId(metadataResponse),
        diagnosticCode: 'twitch_download_metadata_clip_mismatch'
      })
    }
    const landscapeUrl = data[0]?.landscape_download_url
    const portraitUrl = data[0]?.portrait_download_url
    const landscapeUrlAvailable = typeof landscapeUrl === 'string' && landscapeUrl.length > 0
    const portraitUrlAvailable = typeof portraitUrl === 'string' && portraitUrl.length > 0
    const mediaVariant = landscapeUrlAvailable
      ? 'landscape'
      : portraitUrlAvailable
        ? 'portrait'
        : undefined
    const signedUrl = mediaVariant === 'landscape' ? landscapeUrl : portraitUrl
    logDiagnostic({
      event: 'clip.stage',
      stage: 'twitch_media',
      outcome: mediaVariant ? 'selected' : 'failed',
      submissionId: job.id,
      clipId: job.clipId,
      mediaVariant,
      landscapeUrlAvailable,
      portraitUrlAvailable,
      ...(!mediaVariant ? { diagnosticCode: 'twitch_download_urls_unavailable' } : {})
    })
    if (!mediaVariant)
      throw new ClipProcessingFailure('clip_unavailable', false, {
        httpStatus: metadataResponse.status,
        providerRequestId: providerRequestId(metadataResponse),
        diagnosticCode: 'twitch_download_urls_unavailable'
      })
    let mediaUrl: URL
    try {
      mediaUrl = new URL(signedUrl)
    } catch {
      throw new ClipProcessingFailure('clip_unavailable', false, {
        diagnosticCode: 'twitch_download_url_invalid',
        mediaVariant
      })
    }
    const safeUrlDiagnostics: Pick<
      ClipStageEvent,
      'mediaVariant' | 'mediaHostname' | 'mediaUrlProtocol' | 'mediaUrlHasCredentials'
    > = {
      mediaVariant,
      mediaHostname: /^[a-z0-9.-]{1,253}$/i.test(mediaUrl.hostname)
        ? mediaUrl.hostname.toLowerCase()
        : 'invalid',
      mediaUrlProtocol: /^[a-z][a-z0-9+.-]{0,15}:$/i.test(mediaUrl.protocol)
        ? mediaUrl.protocol.toLowerCase()
        : 'invalid:',
      mediaUrlHasCredentials: Boolean(mediaUrl.username || mediaUrl.password)
    }
    if (mediaUrl.protocol !== 'https:')
      throw new ClipProcessingFailure('clip_unavailable', false, {
        diagnosticCode: 'twitch_download_url_protocol_rejected',
        ...safeUrlDiagnostics
      })
    if (mediaUrl.username || mediaUrl.password)
      throw new ClipProcessingFailure('clip_unavailable', false, {
        diagnosticCode: 'twitch_download_url_credentials_rejected',
        ...safeUrlDiagnostics
      })
    if (!TWITCH_CLIP_DOWNLOAD_HOSTS.has(mediaUrl.hostname))
      throw new ClipProcessingFailure('clip_unavailable', false, {
        diagnosticCode: 'twitch_download_url_host_rejected',
        ...safeUrlDiagnostics
      })

    let mediaResponse: Response
    try {
      mediaResponse = await fetcher(mediaUrl, {
        signal: AbortSignal.timeout(30_000),
        redirect: 'error'
      })
    } catch {
      throw new ClipProcessingFailure('clip_unavailable', true, {
        diagnosticCode: 'twitch_cdn_network_error',
        mediaVariant
      })
    }
    if (!mediaResponse.ok) {
      throw new ClipProcessingFailure('clip_unavailable', mediaResponse.status >= 500, {
        httpStatus: mediaResponse.status,
        diagnosticCode: 'twitch_cdn_http_error',
        mediaVariant
      })
    }
    const directory = await mkdtemp(path.join(os.tmpdir(), 'vpn-clip-'))
    const mediaPath = path.join(directory, 'clip.mp4')
    try {
      await saveVideo(mediaResponse, mediaPath)
    } catch (error) {
      await rm(directory, { recursive: true, force: true })
      const failure =
        error instanceof ClipProcessingFailure
          ? error
          : new ClipProcessingFailure('provider_error', true, {
              diagnosticCode: 'twitch_media_io_failed'
            })
      throw new ClipProcessingFailure(failure.code, failure.retryable, {
        ...failure.diagnostics,
        httpStatus: mediaResponse.status,
        mediaVariant
      })
    }
    return {
      path: mediaPath,
      cleanup: () => rm(directory, { recursive: true, force: true })
    }
  }
}
