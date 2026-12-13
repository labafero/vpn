import { defineEventHandler, setResponseStatus } from 'h3'
import { requireObsAgentCredential } from '../../../utils/auth'
import { privateResponse } from '../../../utils/api-error'
import { revokeObsAgentCredential } from '../../../utils/obs-agent-credentials'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const credential = await requireObsAgentCredential(event)
    await revokeObsAgentCredential(credential.token)
    setResponseStatus(event, 204)
    return null
  })
)
