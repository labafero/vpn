import { defineEventHandler, getRouterParam, setResponseStatus } from 'h3'
import { requireVpnChannelUser } from '../../../../../utils/auth'
import { FoundationError, privateResponse } from '../../../../../utils/api-error'
import { getClipTriggerPhrases } from '../../../../../utils/clip-runtime'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const channel = getRouterParam(event, 'id') || ''
    const phraseId = getRouterParam(event, 'phraseId') || ''
    const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i
    if (!uuid.test(channel) || !uuid.test(phraseId)) throw new FoundationError(400)
    const user = await requireVpnChannelUser(event, channel)
    await getClipTriggerPhrases().deactivate(user.userId, channel, phraseId)
    setResponseStatus(event, 204)
    return null
  })
)
