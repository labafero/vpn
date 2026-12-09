import { expect, test } from 'vitest'
import { createTwitchClipsGateway } from '../server/utils/twitch-clips'
import { encryptTokens } from '../server/utils/token-crypto'
import type { ClipAccess } from '../server/utils/clip-repository'
const config = {
  clientId: 'client',
  encryptionKey: Buffer.alloc(32, 8).toString('base64'),
  keyVersion: 'v1'
}
const access = {
  credential: encryptTokens(
    { accessToken: 'secret', refreshToken: 'refresh' },
    config.encryptionKey,
    config.keyVersion
  )
} as ClipAccess
const clip = {
  id: 'ClipId',
  broadcaster_id: '123',
  creator_id: '456',
  title: 'Title',
  video_id: '',
  vod_offset: null,
  created_at: '2026-10-18T00:00:00Z',
  duration: 12,
  language: 'pt',
  view_count: 1,
  thumbnail_url: 'https://temporary.invalid/secret'
}
test('Helix request uses fixed official host and returns only allowed metadata', async () => {
  const gateway = createTwitchClipsGateway(config, async (url, options) => {
    expect(url).toBe('https://api.twitch.tv/helix/clips?id=ClipId')
    expect(options?.redirect).toBe('error')
    return Response.json({ data: [clip] })
  })
  const result = await gateway.getById('ClipId', access)
  expect(result).toMatchObject({ id: 'ClipId', broadcasterId: '123', vodOffset: null })
  expect(JSON.stringify(result)).not.toMatch(/secret|temporary/)
})
test.each([401, 403, 429, 500])('sanitizes Helix HTTP %s', async (status) => {
  const gateway = createTwitchClipsGateway(
    config,
    async () => new Response('provider secret', { status })
  )
  await expect(gateway.getById('ClipId', access)).rejects.toMatchObject({
    statusCode: status < 429 ? 403 : 503
  })
})
test('missing clip returns stable 404', async () => {
  await expect(
    createTwitchClipsGateway(config, async () => Response.json({ data: [] })).getById(
      'ClipId',
      access
    )
  ).rejects.toMatchObject({ statusCode: 404 })
})
test('lists a broadcaster window with bounded cursor pagination and sanitized metadata', async () => {
  const gateway = createTwitchClipsGateway(config, async (url) => {
    expect(url).toBe(
      'https://api.twitch.tv/helix/clips?broadcaster_id=123&first=100&started_at=2026-10-01T00%3A00%3A00.000Z&ended_at=2026-10-02T00%3A00%3A00.000Z&after=page-2'
    )
    return Response.json({ data: [clip], pagination: { cursor: 'next-page' } })
  })
  await expect(
    gateway.listByBroadcaster({
      access: { ...access, broadcasterId: '123' },
      startedAt: '2026-10-01T00:00:00.000Z',
      endedAt: '2026-10-02T00:00:00.000Z',
      after: 'page-2'
    })
  ).resolves.toMatchObject({ items: [{ id: 'ClipId' }], cursor: 'next-page' })
})
test('reads the connected broadcaster creation date from Get Users', async () => {
  const gateway = createTwitchClipsGateway(config, async (url) => {
    expect(url).toBe('https://api.twitch.tv/helix/users?id=123')
    return Response.json({ data: [{ id: '123', created_at: '2018-01-02T03:04:05Z' }] })
  })
  await expect(gateway.getBroadcasterCreatedAt({ ...access, broadcasterId: '123' })).resolves.toBe(
    '2018-01-02T03:04:05Z'
  )
})
test.each([
  { ...clip, duration: -1 },
  { ...clip, vod_offset: -1 },
  { ...clip, id: 'other' },
  { ...clip, broadcaster_id: null },
  { ...clip, created_at: 'invalid' }
])('malformed provider metadata is unavailable', async (invalid) => {
  await expect(
    createTwitchClipsGateway(config, async () => Response.json({ data: [invalid] })).getById(
      'ClipId',
      access
    )
  ).rejects.toMatchObject({ statusCode: 503 })
})

test('targets the current stream archive and sends Twitch the VOD end offset', async () => {
  const broadcaster = { ...access, broadcasterId: '123', scopes: ['channel:manage:clips'] }
  const gateway = createTwitchClipsGateway(config, async (url, options) => {
    const { pathname, searchParams } = new URL(String(url))
    if (pathname === '/helix/streams') {
      expect(searchParams.get('user_id')).toBe('123')
      return Response.json({
        data: [{ id: '456', user_id: '123', type: 'live', started_at: '2026-10-18T00:00:00Z' }]
      })
    }
    if (pathname === '/helix/videos') {
      expect(searchParams.get('user_id')).toBe('123')
      expect(searchParams.get('type')).toBe('archive')
      return Response.json({
        data: [
          { id: '789', stream_id: '999', user_id: '123', type: 'archive', duration: '1h0m8s' },
          { id: '100', stream_id: '456', user_id: '123', type: 'archive', duration: '2m10s' }
        ]
      })
    }
    expect(pathname).toBe('/helix/videos/clips')
    expect(options?.method).toBe('POST')
    expect(Object.fromEntries(searchParams)).toEqual({
      editor_id: '123',
      broadcaster_id: '123',
      vod_id: '100',
      vod_offset: '102',
      duration: '17',
      title: 'Clip VPN'
    })
    return Response.json({ data: [{ id: 'VodClip' }] }, { status: 202 })
  })
  await expect(gateway.getLiveVod(broadcaster)).resolves.toEqual({
    id: '100',
    streamStartedAtMs: Date.parse('2026-10-18T00:00:00Z'),
    duration: 130
  })
  await expect(
    gateway.createVodClip(broadcaster, {
      vodId: '100',
      endOffset: 102,
      duration: 17,
      title: 'Clip VPN'
    })
  ).resolves.toBe('VodClip')
})

test('having another archive never substitutes for the current stream VOD', async () => {
  const broadcaster = { ...access, broadcasterId: '123', scopes: ['channel:manage:clips'] }
  const gateway = createTwitchClipsGateway(config, async (url) =>
    new URL(String(url)).pathname === '/helix/streams'
      ? Response.json({
          data: [{ id: '456', user_id: '123', type: 'live', started_at: '2026-10-18T00:00:00Z' }]
        })
      : Response.json({
          data: [
            { id: '789', stream_id: '999', user_id: '123', type: 'archive', duration: '1h0m8s' }
          ]
        })
  )
  await expect(gateway.getLiveVod(broadcaster)).rejects.toMatchObject({
    statusCode: 503,
    code: 'CLIP_VOD_UNAVAILABLE'
  })
})
