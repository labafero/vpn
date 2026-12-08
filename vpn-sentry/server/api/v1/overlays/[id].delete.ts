import { defineEventHandler, getRouterParam, setResponseStatus } from 'h3'
import { privateResponse } from '../../../utils/api-error'
import { requireVpnUser } from '../../../utils/auth'
import { requireMonitoringUuid } from '../../../utils/monitoring-validation'
import { revokeObsKey } from '../../../utils/obs-overlay'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const user = await requireVpnUser(event)
    await revokeObsKey(user.userId, requireMonitoringUuid(getRouterParam(event, 'id')))
    setResponseStatus(event, 204)
  })
)
