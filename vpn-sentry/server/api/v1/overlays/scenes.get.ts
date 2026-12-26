import { defineEventHandler } from 'h3'
import { privateResponse } from '../../../utils/api-error'
import { requireVpnUser } from '../../../utils/auth'
import { remoteScenes } from '../../../utils/obs-scenes'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const user = await requireVpnUser(event)
    return remoteScenes(user.userId)
  })
)
