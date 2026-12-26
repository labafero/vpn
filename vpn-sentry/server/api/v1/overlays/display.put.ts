import type { components } from '@vpn/contracts'
import { defineEventHandler, readBody } from 'h3'
import { privateResponse } from '../../../utils/api-error'
import { requireVpnUser } from '../../../utils/auth'
import { chooseOverlay } from '../../../utils/obs-overlay'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const user = await requireVpnUser(event)
    return chooseOverlay(user.userId, await readBody<components['schemas']['ObsDisplay']>(event))
  })
)
