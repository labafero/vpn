import { getDefaultPhraseService } from '../../../../utils/clip-runtime'
import { readBody, defineEventHandler, getRouterParam } from 'h3'
import { privateResponse } from '../../../../utils/api-error'
import { requireMonitoringUuid } from '../../../../utils/monitoring-validation'
import { requirePhraseAdmin } from '../../../../utils/phrase-admin'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    await requirePhraseAdmin(event)
    return getDefaultPhraseService().update(
      requireMonitoringUuid(getRouterParam(event, 'phraseId')),
      await readBody(event)
    )
  })
)
