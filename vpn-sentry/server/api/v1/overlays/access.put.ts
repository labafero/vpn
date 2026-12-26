import { defineEventHandler, readBody } from 'h3'
import { privateResponse } from '../../../utils/api-error'
import { requireVpnUser } from '../../../utils/auth'
import { requireMonitoringUuid } from '../../../utils/monitoring-validation'
import { selectObsChannel } from '../../../utils/obs-overlay'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const user = await requireVpnUser(event)
    const body = await readBody<{ channelId?: unknown }>(event)
    const id = body?.channelId
    return selectObsChannel(
      user.userId,
      id === null ? null : requireMonitoringUuid(typeof id === 'string' ? id : undefined)
    )
  })
)
