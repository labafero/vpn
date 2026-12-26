import type { components } from '@vpn/contracts'
import { defineEventHandler, readBody } from 'h3'
import { privateResponse } from '../../../utils/api-error'
import { requireVpnUser } from '../../../utils/auth'
import { switchScene } from '../../../utils/obs-scenes'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const user = await requireVpnUser(event)
    return switchScene(user.userId, await readBody<components['schemas']['ObsSwitch']>(event))
  })
)
