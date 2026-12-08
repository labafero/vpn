import { defineEventHandler, getRouterParam } from 'h3'
import { privateResponse } from '../../../utils/api-error'
import { requireVpnUser } from '../../../utils/auth'
import { requireMonitoringUuid } from '../../../utils/monitoring-validation'
import { readObsAccess } from '../../../utils/obs-overlay'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const user = await requireVpnUser(event)
    return readObsAccess(user.userId, requireMonitoringUuid(getRouterParam(event, 'id')))
  })
)
