import { createHash, randomBytes } from 'node:crypto'
import { FoundationError } from './api-error'
import { getFoundationDatabase } from './private-database'

export function isObsKey(value: string | undefined): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
}

function digest(key: string) {
  return createHash('sha256').update(key).digest('hex')
}

export async function issueObsKey(ownerId: string, channelId: string) {
  const key = randomBytes(32).toString('base64url')
  const sql = getFoundationDatabase()
  const rows = await sql<{ expires_at: Date }[]>`
    INSERT INTO private.obs_overlay_keys(channel_id, token_hash, expires_at)
    SELECT c.id, ${digest(key)}, now() + interval '90 days'
    FROM public.channels c JOIN public.provider_connections pc ON pc.id = c.connection_id
    WHERE c.id = ${channelId} AND c.owner_id = ${ownerId} AND pc.status = 'connected'
    ON CONFLICT (channel_id) DO UPDATE SET
      token_hash = EXCLUDED.token_hash, issued_at = EXCLUDED.issued_at, expires_at = EXCLUDED.expires_at
    RETURNING expires_at
  `
  if (!rows[0]) throw new FoundationError(404)
  return { key, expiresAt: rows[0].expires_at.toISOString() }
}

export async function revokeObsKey(ownerId: string, channelId: string) {
  const sql = getFoundationDatabase()
  await sql`
    DELETE FROM private.obs_overlay_keys k USING public.channels c
    WHERE k.channel_id = c.id AND c.id = ${channelId} AND c.owner_id = ${ownerId}
  `
}

export async function requireObsKey(key: string | undefined) {
  if (!isObsKey(key)) throw new FoundationError(401)
  const sql = getFoundationDatabase()
  const rows = await sql<{ channelId: string; ownerId: string }[]>`
    SELECT c.id AS "channelId", c.owner_id AS "ownerId"
    FROM private.obs_overlay_keys k
    JOIN public.channels c ON c.id = k.channel_id
    JOIN public.provider_connections pc ON pc.id = c.connection_id
    WHERE k.token_hash = ${digest(key)} AND k.expires_at > now()
      AND pc.status = 'connected' AND pc.connected_at <= k.issued_at
  `
  if (!rows[0]) throw new FoundationError(401)
  return rows[0]
}
