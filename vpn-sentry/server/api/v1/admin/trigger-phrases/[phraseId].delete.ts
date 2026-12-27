import { setResponseStatus, defineEventHandler } from 'h3'
import { privateResponse } from '../../../../utils/api-error'
import { defaultPhraseId, requirePhraseAdmin } from '../../../../utils/default-phrases'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const phrases = await requirePhraseAdmin(event)
    await phrases.remove(defaultPhraseId(event))
    setResponseStatus(event, 204)
    return null
  })
)
