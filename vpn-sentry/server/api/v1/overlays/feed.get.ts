import type { ClipSubmissionList, MonitoringChannel, components } from '@vpn/contracts'
import { defineEventHandler, getHeader, getQuery } from 'h3'
import { FoundationError, privateResponse } from '../../../utils/api-error'
import { getClipIngestionService, getClipTriggerPhrases } from '../../../utils/clip-runtime'
import { getMonitoringService } from '../../../utils/monitoring-runtime'
import { getFoundationDatabase } from '../../../utils/private-database'
import { requireObsKey } from '../../../utils/obs-overlay'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const key = getHeader(event, 'x-vpn-overlay-key')
    const { channelId, ownerId } = await requireObsKey(key)
    const { sessions, clips } = getQuery(event)
    if (
      (sessions !== undefined && (typeof sessions !== 'string' || sessions.length > 256)) ||
      (clips !== undefined && (typeof clips !== 'string' || clips.length > 512)) ||
      (sessions !== undefined && clips !== undefined)
    )
      throw new FoundationError(400)

    const monitor = getMonitoringService()
    const intake = getClipIngestionService()
    const listSessions = async (cursor?: string) => {
      const page = await monitor.listSessions(ownerId, false, channelId, cursor)
      return {
        items: page.items.map(({ ownerId, ...session }) => session),
        nextCursor: page.nextCursor
      }
    }
    const listClips = async (cursor?: string) =>
      (await intake.list(ownerId, channelId, { cursor })) as ClipSubmissionList

    if (typeof sessions === 'string' || typeof clips === 'string') {
      const page =
        typeof sessions === 'string'
          ? { sessions: await listSessions(sessions) }
          : { clips: await listClips(typeof clips === 'string' ? clips : undefined) }
      await requireObsKey(key, channelId)
      return page satisfies components['schemas']['ObsOverlayFeed']
    }

    const sql = getFoundationDatabase()
    // These repositories serialize owner-scoped reads with the same advisory
    // lock. Running them in parallel only queues transactions behind that lock
    // and ties up every connection in the small serverless pool.
    const channels = await monitor.listChannels(ownerId, false)
    const sessionPage = await listSessions()
    const clipPage = await listClips()
    const clipConsent = await intake.getConsent(ownerId, channelId)
    const triggers = await getClipTriggerPhrases().list(ownerId, channelId)
    const [character] = await sql<{ character_name: string }[]>`
      SELECT c.character_name
      FROM public.broadcast_config b
      JOIN public.character_config c ON c.user_id = b.user_id AND c.cidade = b.cidade
      WHERE b.user_id = ${ownerId}
    `
    await requireObsKey(key, channelId)
    const channel = channels.find((channel) => channel.id === channelId)
    if (channel?.connectionStatus !== 'connected') throw new FoundationError(401)
    return {
      characterName: character?.character_name.trim() || null,
      channel: channel as MonitoringChannel,
      sessions: sessionPage,
      clips: clipPage,
      clipConsent,
      triggers
    } satisfies components['schemas']['ObsOverlayFeed']
  })
)
