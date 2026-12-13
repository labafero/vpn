import { createHash, randomBytes } from 'node:crypto'
import { FoundationError } from './api-error'
import { getFoundationDatabase, getFoundationRepository } from './private-database'

const tokenPrefix = 'vpnobs_'
const tokenPattern = /^vpnobs_[A-Za-z0-9_-]{43}$/

export type ObsAgentIdentity = {
  userId: string
  channelId: string
  sourceSessionId: string
}

function digest(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export function isObsAgentToken(token: string | undefined): token is string {
  return typeof token === 'string' && tokenPattern.test(token)
}

export async function issueObsAgentCredential(
  userId: string,
  channelId: string,
  sourceSessionId: string
) {
  const token = `${tokenPrefix}${randomBytes(32).toString('base64url')}`
  const sql = getFoundationDatabase()

  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${channelId}, 0))`
    const channels = await tx`
      SELECT c.id
      FROM public.channels c
      JOIN public.provider_connections pc ON pc.id = c.connection_id
      WHERE c.id = ${channelId} AND c.owner_id = ${userId} AND pc.status = 'connected'
      FOR UPDATE OF c, pc
    `
    if (!channels[0]) throw new FoundationError(403)

    await tx`
      INSERT INTO private.obs_agent_credentials(channel_id, user_id, source_session_id, token_hash)
      VALUES (${channelId}, ${userId}, ${sourceSessionId}, ${digest(token)})
      ON CONFLICT (channel_id) DO UPDATE
        SET user_id = EXCLUDED.user_id,
          source_session_id = EXCLUDED.source_session_id,
          token_hash = EXCLUDED.token_hash,
          created_at = now()
    `
  })

  return { token, userId, channelId }
}

export async function resolveObsAgentCredential(token: string): Promise<ObsAgentIdentity> {
  const sql = getFoundationDatabase()
  const rows = await sql<ObsAgentIdentity[]>`
    SELECT credential.user_id AS "userId",
      credential.channel_id AS "channelId",
      credential.source_session_id AS "sourceSessionId"
    FROM private.obs_agent_credentials credential
    JOIN public.channels channel
      ON channel.id = credential.channel_id AND channel.owner_id = credential.user_id
    WHERE credential.token_hash = ${digest(token)}
  `
  const credential = rows[0]
  if (!credential) throw new FoundationError(401)
  if (
    !(await getFoundationRepository().sessionActive(credential.userId, credential.sourceSessionId))
  )
    throw new FoundationError(401)
  return credential
}

export async function revokeObsAgentCredential(token: string) {
  const sql = getFoundationDatabase()
  await sql`
    DELETE FROM private.obs_agent_credentials
    WHERE token_hash = ${digest(token)}
  `
}
