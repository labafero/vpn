import { defineEventHandler, readBody } from 'h3'
import { requireVpnUser, requireVpnSessionId } from '../../../utils/auth'
import { FoundationError, privateResponse } from '../../../utils/api-error'
import { issueObsAgentCredential } from '../../../utils/obs-agent-credentials'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const user = await requireVpnUser(event)
    const body = await readBody<{ channelId?: unknown }>(event)
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).some((key) => key !== 'channelId') ||
      typeof body.channelId !== 'string' ||
      !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(body.channelId)
    )
      throw new FoundationError(400)
    return issueObsAgentCredential(user.userId, body.channelId, requireVpnSessionId(event))
  })
)
