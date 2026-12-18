import { execFileSync } from 'node:child_process'
import { path as ffmpeg } from '@seankit/ffmpeg'
import { extractClipAudio } from '../server/utils/clip-audio'
import { readFile } from 'node:fs/promises'
import { expect, test, vi } from 'vitest'
import { createTwitchClipDownloader } from '../server/utils/clip-media'
import { encryptTokens } from '../server/utils/token-crypto'
import type { ClipProcessingJob } from '../server/utils/clip-processing'

const encryptionKey = Buffer.alloc(32, 0xab).toString('base64')
const job: ClipProcessingJob = {
  id: 'submission-1',
  ownerId: 'owner-1',
  channelId: 'channel-1',
  clipId: 'ClipId',
  canonicalUrl: 'https://clips.twitch.tv/ClipId',
  broadcasterId: '123',
  durationSeconds: 12,
  consentRevision: 'revision-1',
  credential: {
    ...encryptTokens(
      { accessToken: 'twitch-token', refreshToken: 'refresh-token' },
      encryptionKey,
      'v1'
    ),
    scopes: ['channel:manage:clips'],
    expiresAt: '2027-01-01T00:00:00.000Z',
    validatedAt: '2026-10-31T00:00:00.000Z',
    retryUntil: null
  }
}

test('downloads only the authorized clip using Twitch official metadata and a signed CDN URL', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        data: [
          {
            clip_id: 'ClipId',
            landscape_download_url: 'https://production.assets.clips.twitchcdn.net/signed.mp4',
            portrait_download_url: null
          }
        ]
      })
    )
    .mockResolvedValueOnce(
      new Response(new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 0, 0, 0, 0]))
    )
  const download = createTwitchClipDownloader(
    { clientId: 'client-id', encryptionKey, keyVersion: 'v1' },
    fetcher as typeof fetch
  )
  const media = await download(job)
  expect(fetcher).toHaveBeenCalledTimes(2)
  const [helixUrl, helixInit] = fetcher.mock.calls[0]!
  expect(String(helixUrl)).toContain('/helix/clips/downloads?')
  expect(String(helixUrl)).toContain('broadcaster_id=123')
  expect(String(helixUrl)).toContain('editor_id=123')
  expect(String(helixUrl)).toContain('clip_id=ClipId')
  expect((helixInit?.headers as Record<string, string>).Authorization).toBe('Bearer twitch-token')
  expect((await readFile(media.path)).byteLength).toBe(12)
  await media.cleanup()
})

test('rejects a signed URL outside the Twitch clip CDN', async () => {
  const fetcher = vi.fn(async () =>
    Response.json({
      data: [
        {
          clip_id: 'ClipId',
          landscape_download_url: 'https://attacker.example/clip.mp4',
          portrait_download_url: null
        }
      ]
    })
  )
  const download = createTwitchClipDownloader(
    { clientId: 'client-id', encryptionKey, keyVersion: 'v1' },
    fetcher as typeof fetch
  )
  await expect(download(job)).rejects.toMatchObject({ code: 'clip_unavailable' })
  expect(fetcher).toHaveBeenCalledOnce()
})

function downloadFixture(response: Response) {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        data: [
          {
            clip_id: job.clipId,
            landscape_download_url: 'https://production.assets.clips.twitchcdn.net/fixture.mp4'
          }
        ]
      })
    )
    .mockResolvedValueOnce(response)
  return createTwitchClipDownloader(
    { clientId: 'client-id', encryptionKey, keyVersion: 'v1' },
    fetcher as typeof fetch
  )(job)
}

function makeVideo(audio: boolean) {
  if (!ffmpeg) throw new Error('Expected the packaged FFmpeg for this platform')
  return execFileSync(ffmpeg, [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=size=64x64',
    ...(audio ? ['-f', 'lavfi', '-i', 'sine=frequency=440'] : []),
    '-t',
    '1',
    '-c:v',
    'mpeg4',
    '-c:a',
    'aac',
    '-movflags',
    'frag_keyframe+empty_moov',
    '-f',
    'mp4',
    'pipe:1'
  ])
}

test('extracts playable mono MP3 from MP4 above 25 MiB and cleans up', async () => {
  // Pad with a valid free-space box instead of encoding 26 MiB of video in CI.
  const padding = new Uint8Array(26 * 1024 * 1024)
  new DataView(padding.buffer).setUint32(0, padding.length)
  padding.set(new TextEncoder().encode('free'), 4)
  const media = await downloadFixture(
    new Response(new Blob([new Uint8Array(makeVideo(true)), padding]))
  )
  try {
    const mp3 = await extractClipAudio(media.path)
    expect(mp3.length).toBeLessThan(16000)
    const pcm = execFileSync(
      ffmpeg!,
      ['-v', 'error', '-f', 'mp3', '-i', 'pipe:0', '-f', 's16le', 'pipe:1'],
      { input: mp3 }
    )
    expect(pcm.length).toBeGreaterThanOrEqual(32000)
    expect(pcm.length).toBeLessThan(40000)
  } finally {
    await media.cleanup()
  }
  await expect(readFile(media.path)).rejects.toMatchObject({ code: 'ENOENT' })
})

test('rejects video without audio before transcription', async () => {
  const media = await downloadFixture(new Response(new Uint8Array(makeVideo(false))))
  try {
    await expect(extractClipAudio(media.path)).rejects.toMatchObject({
      code: 'invalid_media',
      retryable: false
    })
  } finally {
    await media.cleanup()
  }
})

test('rejects oversized Twitch downloads before reading the body', async () => {
  await expect(
    downloadFixture(new Response('x', { headers: { 'content-length': String(129 * 1024 * 1024) } }))
  ).rejects.toMatchObject({
    code: 'invalid_media',
    diagnostics: { diagnosticCode: 'twitch_cdn_media_too_large' }
  })
})

test('cancels an oversized stream even without a Content-Length', async () => {
  const chunk = new Uint8Array(1024 * 1024)
  const cancel = vi.fn()
  let chunks = 0
  const body = new ReadableStream({
    pull(controller) {
      if (++chunks > 132) controller.close()
      else controller.enqueue(chunk)
    },
    cancel
  })
  await expect(downloadFixture(new Response(body))).rejects.toMatchObject({
    code: 'invalid_media',
    diagnostics: { diagnosticCode: 'twitch_cdn_media_too_large' }
  })
  expect(cancel).toHaveBeenCalledOnce()
})
