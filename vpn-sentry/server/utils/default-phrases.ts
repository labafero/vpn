import type { ClipTriggerPhrase } from './clip-trigger-phrases'
import { parsePhraseCreate, parsePhraseUpdate, type PhraseUpdate } from './phrase-validation'

export type DefaultPhraseRepository = {
  list(): Promise<ClipTriggerPhrase[]>
  create(text: string): Promise<ClipTriggerPhrase>
  update(id: string, input: PhraseUpdate): Promise<ClipTriggerPhrase>
  remove(id: string): Promise<ClipTriggerPhrase>
}

export function createDefaultPhraseService(repository: DefaultPhraseRepository) {
  return {
    list: () => repository.list(),
    create: (body: unknown) => repository.create(parsePhraseCreate(body)),
    update: (id: string, body: unknown) => repository.update(id, parsePhraseUpdate(body)),
    remove: (id: string) => repository.remove(id)
  }
}
