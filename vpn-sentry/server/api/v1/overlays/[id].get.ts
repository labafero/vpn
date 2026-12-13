import { defineEventHandler, getRouterParam } from 'h3'
import { privateResponse } from '../../../utils/api-error'
import { requireVpnChannelUser } from '../../../utils/auth'
import { requireMonitoringUuid } from '../../../utils/monitoring-validation'
import { readObsAccess } from '../../../utils/obs-overlay'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const channelId = requireMonitoringUuid(getRouterParam(event, 'id'))
    const user = await requireVpnChannelUser(event, channelId)
    return readObsAccess(user.userId, channelId)
  })
)
