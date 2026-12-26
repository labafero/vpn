import type { components } from '@vpn/contracts'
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

type Display = components['schemas']['ObsDisplay']
const groups = {
  oculto: 'scene',
  comecando: 'scene',
  pausa: 'scene',
  encerrando: 'scene',
  'fora-do-ar': 'scene',
  jornal: 'news',
  idle: 'news',
  'stream-signal': 'news',
  'stream-signal-deck': 'news',
  'stream-signal-deck-random': 'news',
  handcam: 'monitor',
  'handcam-gif': 'monitor',
  cinema: 'monitor',
  'tarja-inferior': 'monitor'
} satisfies Record<Display['source'], string>

const hidden: Display = { source: 'oculto', showData: false }
type OverlayAccount = {
  display: Display
  ownerId: string
  channelId: string | null
  editorial: boolean
}

async function lookup(ownerId: string | null, token: string | null) {
  const sql = getFoundationDatabase()
  const [row] = await sql<(OverlayAccount & { encrypted_key: EncryptedSecret })[]>`
    SELECT k.owner_id AS "ownerId", k.encrypted_key,
      jsonb_build_object('source',k.active_source,'showData',k.show_data) AS display,
      CASE WHEN pc.status = 'connected' AND pc.connected_at <= k.selected_at THEN c.id END AS "channelId",
      EXISTS(SELECT 1 FROM public.editorial_members e WHERE e.user_id = k.owner_id) AS editorial
    FROM private.account_overlay_tokens k
    LEFT JOIN public.channels c ON c.id = k.channel_id AND c.owner_id = k.owner_id
    LEFT JOIN public.provider_connections pc ON pc.id = c.connection_id
    WHERE k.owner_id = ${ownerId} OR k.token_hash = ${token}
  `
  if (row) {
    const group = groups[row.display.source]
    if ((group === 'news' && !row.editorial) || (group === 'monitor' && !row.channelId))
      row.display = hidden
  }
  return row
}

export async function readObsAccess(ownerId: string, agentChannel?: string) {
  const row = await lookup(ownerId, null)
  if (!row || (agentChannel && row.channelId !== agentChannel))
    return { key: null, channelId: null, editorial: false, display: hidden }
  const config = encryptionConfig()
  return {
    key: decryptSecret(row.encrypted_key, config.key, config.version),
    channelId: row.channelId,
    display: row.display,
    editorial: row.editorial
  }
}

export async function issueObsKey(ownerId: string) {
  const key = randomBytes(32).toString('base64url')
  const config = encryptionConfig()
  const sql = getFoundationDatabase()
  const encrypted = sql.json(encryptSecret(key, config.key, config.version))
  await sql`
    INSERT INTO private.account_overlay_tokens(owner_id,token_hash,encrypted_key)
    VALUES (${ownerId},${digest(key)},${encrypted})
    ON CONFLICT (owner_id) DO UPDATE SET token_hash = EXCLUDED.token_hash,
      encrypted_key = EXCLUDED.encrypted_key, issued_at = EXCLUDED.issued_at
  `
  return readObsAccess(ownerId)
}

export async function selectObsChannel(ownerId: string, channelId: string | null) {
  const sql = getFoundationDatabase()
  const [row] = await sql`
    UPDATE private.account_overlay_tokens k SET channel_id = ${channelId}, selected_at = now()
    WHERE k.owner_id = ${ownerId} AND (${channelId}::uuid IS NULL OR EXISTS (
      SELECT 1 FROM public.channels c JOIN public.provider_connections pc ON pc.id = c.connection_id
      WHERE c.id = ${channelId} AND c.owner_id = k.owner_id AND pc.status = 'connected'
    ))
    RETURNING owner_id
  `
  if (!row) throw new FoundationError(404)
  return readObsAccess(ownerId)
}

export async function revokeObsKey(ownerId: string) {
  const sql = getFoundationDatabase()
  await sql`DELETE FROM private.account_overlay_tokens WHERE owner_id = ${ownerId}`
}

export async function resolveObsSource(key: string | undefined): Promise<OverlayAccount> {
  if (!isObsKey(key)) throw new FoundationError(401)
  const row = await lookup(null, digest(key))
  if (!row) throw new FoundationError(401)
  return {
    ownerId: row.ownerId,
    channelId: row.channelId,
    editorial: row.editorial,
    display: row.display
  }
}

export async function requireObsKey(key: string | undefined, expectedChannel?: string) {
  const { channelId, ownerId } = await resolveObsSource(key)
  if (!channelId || (expectedChannel && channelId !== expectedChannel))
    throw new FoundationError(401)
  return { channelId, ownerId }
}

export async function chooseOverlay(ownerId: string, display: Display) {
  if (
    !display ||
    typeof display.source !== 'string' ||
    !Object.hasOwn(groups, display.source) ||
    typeof display.showData !== 'boolean'
  )
    throw new FoundationError(400)
  const group = groups[display.source]
  const account = await lookup(ownerId, null)
  if (!account) throw new FoundationError(404)
  if ((group === 'news' && !account.editorial) || (group === 'monitor' && !account.channelId))
    throw new FoundationError(403)
  const sql = getFoundationDatabase()
  await sql`UPDATE private.account_overlay_tokens SET active_source=${display.source}, show_data=${group === 'monitor' && display.showData} WHERE owner_id=${ownerId}`
  return readObsAccess(ownerId)
}
