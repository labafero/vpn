import { getDefaultPhraseService } from '../../../../utils/clip-runtime'
import { readBody, defineEventHandler } from 'h3'
import { privateResponse } from '../../../../utils/api-error'
import { requirePhraseAdmin } from '../../../../utils/phrase-admin'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    await requirePhraseAdmin(event)
    return getDefaultPhraseService().create(await readBody(event))
  })
)
