import * as v from 'valibot'
import { FoundationError } from './api-error'
import { normalizeClipPhrase } from './clip-detection'

const phraseText = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(200),
  v.check((text) => normalizeClipPhrase(text).length > 0)
)
const createSchema = v.strictObject({ text: phraseText })
const updateSchema = v.pipe(
  v.strictObject({ text: v.optional(phraseText), enabled: v.optional(v.boolean()) }),
  v.check(({ text, enabled }) => text !== undefined || enabled !== undefined)
)

export type PhraseUpdate = v.InferOutput<typeof updateSchema>

export function parsePhraseCreate(body: unknown) {
  const result = v.safeParse(createSchema, body)
  if (!result.success) throw new FoundationError(400)
  return result.output.text
}

export function parsePhraseUpdate(body: unknown) {
  const result = v.safeParse(updateSchema, body)
  if (!result.success) throw new FoundationError(400)
  return result.output
}
