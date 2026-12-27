import type postgres from 'postgres'
import { FoundationError } from './api-error'
import { normalizeClipPhrase } from './clip-detection'
import type { DefaultPhraseRepository } from './default-phrases'
import type { ClipTriggerPhrase } from './clip-trigger-phrases'

export function createDefaultPhraseRepository(sql: postgres.Sql): DefaultPhraseRepository {
  async function write(work: (tx: postgres.TransactionSql) => Promise<ClipTriggerPhrase[]>) {
    try {
      return await sql.begin(async (tx) => {
        await tx`SELECT pg_advisory_xact_lock(810081)`
        const [row] = await work(tx)
        if (!row) throw new FoundationError(404)
        return row
      })
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw new FoundationError(400)
      throw error
    }
  }
  return {
    list: () =>
      sql<
        ClipTriggerPhrase[]
      >`SELECT id,text,version,enabled FROM private.default_trigger_phrases ORDER BY created_at,id`,
    create(text) {
      return write(
        (tx) => tx<
          ClipTriggerPhrase[]
        >`INSERT INTO private.default_trigger_phrases(text,normalized_text)
VALUES (${text},${normalizeClipPhrase(text)}) RETURNING id,text,version,enabled`
      )
    },
    update(id, { text, enabled }) {
      return write(
        (tx) => tx<ClipTriggerPhrase[]>`UPDATE private.default_trigger_phrases SET
text=COALESCE(${text ?? null},text),normalized_text=COALESCE(${text ? normalizeClipPhrase(text) : null},normalized_text),
version=version+COALESCE((text<>${text ?? null})::integer,0),enabled=COALESCE(${enabled ?? null},enabled)
WHERE id=${id} RETURNING id,text,version,enabled`
      )
    },
    remove: (id: string) =>
      write(
        (tx) =>
          tx<
            ClipTriggerPhrase[]
          >`DELETE FROM private.default_trigger_phrases WHERE id=${id} RETURNING id,text,version,enabled`
      )
  }
}
