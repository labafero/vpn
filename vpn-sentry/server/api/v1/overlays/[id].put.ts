import { defineEventHandler, getRouterParam, readBody } from 'h3'
import { privateResponse } from '../../../utils/api-error'
import { requireVpnUser } from '../../../utils/auth'
import { requireMonitoringUuid } from '../../../utils/monitoring-validation'
import { rememberObsKey } from '../../../utils/obs-overlay'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const user = await requireVpnUser(event)
    const body = await readBody<{ key?: unknown } | undefined>(event)
    return rememberObsKey(
      user.userId,
      requireMonitoringUuid(getRouterParam(event, 'id')),
      body?.key
    )
  })
)
