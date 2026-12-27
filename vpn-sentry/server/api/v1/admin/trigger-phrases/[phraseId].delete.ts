import { getDefaultPhraseService } from '../../../../utils/clip-runtime'
import { setResponseStatus, defineEventHandler, getRouterParam } from 'h3'
import { privateResponse } from '../../../../utils/api-error'
import { requireMonitoringUuid } from '../../../../utils/monitoring-validation'
import { requirePhraseAdmin } from '../../../../utils/phrase-admin'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    await requirePhraseAdmin(event)
    await getDefaultPhraseService().remove(requireMonitoringUuid(getRouterParam(event, 'phraseId')))
    setResponseStatus(event, 204)
    return null
  })
)
