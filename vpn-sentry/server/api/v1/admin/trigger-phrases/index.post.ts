import { readBody, defineEventHandler } from 'h3'
import { privateResponse } from '../../../../utils/api-error'
import { requirePhraseAdmin } from '../../../../utils/default-phrases'

export default defineEventHandler((event) =>
  privateResponse(event, async () => {
    const phrases = await requirePhraseAdmin(event)
    return phrases.create(await readBody(event))
  })
)
