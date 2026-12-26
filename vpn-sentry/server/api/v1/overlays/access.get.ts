import { defineEventHandler, getHeader } from 'h3'
import { privateResponse } from '../../../utils/api-error'
import { requireObsAgentCredential, requireVpnUser } from '../../../utils/auth'
import { readObsAccess } from '../../../utils/obs-overlay'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    if (getHeader(event, 'authorization')?.startsWith('Bearer vpnobs_')) {
      const agent = await requireObsAgentCredential(event)
      return readObsAccess(agent.userId, agent.channelId)
    }
    const user = await requireVpnUser(event)
    return readObsAccess(user.userId)
  })
)
