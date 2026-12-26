import type { components } from '@vpn/contracts'
import { defineEventHandler, readBody } from 'h3'
import { privateResponse } from '../../../utils/api-error'
import { requireObsAgentCredential } from '../../../utils/auth'
import { syncScenes } from '../../../utils/obs-scenes'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const user = await requireObsAgentCredential(event)
    return syncScenes(user, await readBody<components['schemas']['ObsReport']>(event))
  })
)
