import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { requireVpnChannelUser } from '../../../../utils/auth'
import { FoundationError, privateResponse } from '../../../../utils/api-error'
import { getClipTriggerPhrases } from '../../../../utils/clip-runtime'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const channel = getRouterParam(event, 'id') || ''
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(channel)) throw new FoundationError(400)
    const user = await requireVpnChannelUser(event, channel)
    return getClipTriggerPhrases().create(user.userId, channel, await readBody(event))
  })
)
