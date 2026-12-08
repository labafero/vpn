import { createHash, randomBytes } from 'node:crypto'
import { FoundationError } from './api-error'
import { getFoundationDatabase } from './private-database'
import { decryptSecret, encryptSecret, type EncryptedSecret } from './token-crypto'

export function isObsKey(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)
}

function digest(key: string) {
  return createHash('sha256').update(key).digest('hex')
}

function encryptionConfig() {
  const key = process.env.NUXT_TOKEN_ENCRYPTION_KEY || ''
  const version = process.env.NUXT_TOKEN_KEY_VERSION
  if (!version) throw new FoundationError(503)
  return { key, version: `obs-overlay:${version}` }
}

export async function readObsAccess(ownerId: string, channelId: string) {
  const sql = getFoundationDatabase()
  const [row] = await sql<{ encrypted_key: EncryptedSecret | null }[]>`
    SELECT k.encrypted_key
    FROM private.obs_overlay_keys k
    JOIN public.channels c ON c.id = k.channel_id
    JOIN public.provider_connections pc ON pc.id = c.connection_id
    WHERE c.id = ${channelId} AND c.owner_id = ${ownerId}
      AND k.expires_at > now() AND pc.status = 'connected' AND pc.connected_at <= k.issued_at
  `
  if (!row?.encrypted_key) return { key: null, legacy: Boolean(row) }
  const config = encryptionConfig()
  return { key: decryptSecret(row.encrypted_key, config.key, config.version), legacy: false }
}

export async function issueObsKey(ownerId: string, channelId: string) {
  const key = randomBytes(32).toString('base64url')
  const config = encryptionConfig()
  const sql = getFoundationDatabase()
  const encrypted = sql.json(encryptSecret(key, config.key, config.version))
  const rows = await sql`
    INSERT INTO private.obs_overlay_keys(channel_id, token_hash, expires_at, encrypted_key)
    SELECT c.id, ${digest(key)}, 'infinity'::timestamptz, ${encrypted}
    FROM public.channels c JOIN public.provider_connections pc ON pc.id = c.connection_id
    WHERE c.id = ${channelId} AND c.owner_id = ${ownerId} AND pc.status = 'connected'
    ON CONFLICT (channel_id) DO UPDATE SET
      token_hash = EXCLUDED.token_hash, issued_at = EXCLUDED.issued_at,
      expires_at = EXCLUDED.expires_at, encrypted_key = EXCLUDED.encrypted_key
    RETURNING channel_id
  `
  if (!rows[0]) throw new FoundationError(404)
  return { key, legacy: false }
}

export async function rememberObsKey(ownerId: string, channelId: string, key: unknown) {
  if (!isObsKey(key)) throw new FoundationError(400)
  const config = encryptionConfig()
  const sql = getFoundationDatabase()
  const encrypted = sql.json(encryptSecret(key, config.key, config.version))
  const rows = await sql`
    UPDATE private.obs_overlay_keys k
    SET encrypted_key = ${encrypted}, expires_at = 'infinity'::timestamptz
    FROM public.channels c JOIN public.provider_connections pc ON pc.id = c.connection_id
    WHERE k.channel_id = c.id AND c.id = ${channelId} AND c.owner_id = ${ownerId}
      AND k.token_hash = ${digest(key)} AND k.expires_at > now()
      AND pc.status = 'connected' AND pc.connected_at <= k.issued_at
    RETURNING k.channel_id
  `
  if (!rows[0]) throw new FoundationError(404)
  return { key, legacy: false }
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
