import { getDefaultPhraseService } from '../../../../utils/clip-runtime'
import { defineEventHandler } from 'h3'
import { privateResponse } from '../../../../utils/api-error'
import { requirePhraseAdmin } from '../../../../utils/phrase-admin'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    await requirePhraseAdmin(event)
    return getDefaultPhraseService().list()
  })
)
