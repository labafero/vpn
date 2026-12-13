import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { requireVpnChannelUser } from '../../../../../utils/auth'
import { FoundationError, privateResponse } from '../../../../../utils/api-error'
import { getClipIngestionService } from '../../../../../utils/clip-runtime'
import { trackClipTriggerStage } from '../../../../../utils/clip-ingestion'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const channel = getRouterParam(event, 'id') || ''
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(channel)) throw new FoundationError(400)
    const user = await trackClipTriggerStage('authenticate_request', () =>
      requireVpnChannelUser(event, channel)
    )
    const body = await trackClipTriggerStage('read_request_body', () => readBody(event))
    return getClipIngestionService().createFromLive(user.userId, channel, body)
  })
)
