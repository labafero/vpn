import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, test, vi } from 'vitest'
import {
  issueObsKey,
  readObsAccess,
  rememberObsKey,
  requireObsKey,
  revokeObsKey
} from '../server/utils/obs-overlay'

const { getFoundationDatabase } = vi.hoisted(() => ({ getFoundationDatabase: vi.fn() }))
vi.mock('../server/utils/private-database', () => ({ getFoundationDatabase }))

const owner = '00000000-0000-0000-0000-000000000001'
const other = '00000000-0000-0000-0000-000000000002'
const channel = '00000000-0000-0000-0000-000000000003'
const legacy = 'a'.repeat(43)
const tokenHash = createHash('sha256').update(legacy).digest('hex')

test('preserves the OBS link, exposes it only to the owner, and supports replacement and revocation', async () => {
  const db = new PGlite()
  vi.stubEnv('NUXT_TOKEN_ENCRYPTION_KEY', Buffer.alloc(32, 9).toString('base64'))
  vi.stubEnv('NUXT_TOKEN_KEY_VERSION', 'v1')
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE vpn_sentry;
      CREATE SCHEMA private;
      CREATE TABLE public.provider_connections(id uuid PRIMARY KEY, status text, connected_at timestamptz);
      CREATE TABLE public.channels(id uuid PRIMARY KEY, owner_id uuid, connection_id uuid);
      GRANT USAGE ON SCHEMA private TO vpn_sentry;
      GRANT SELECT ON public.provider_connections, public.channels TO vpn_sentry;
      INSERT INTO public.provider_connections VALUES ('${owner}', 'connected', now());
      INSERT INTO public.channels VALUES ('${channel}', '${owner}', '${owner}');`)
    const apply = async (suffix: string) => {
      const file = readdirSync('supabase/migrations').find((name) => name.endsWith(suffix))!
      await db.exec(readFileSync(`supabase/migrations/${file}`, 'utf8'))
    }
    await apply('_obs_overlay_keys.sql')
    await db.query(
      `INSERT INTO private.obs_overlay_keys(channel_id, token_hash, expires_at)
      VALUES ($1, $2, now() + interval '1 day')`,
      [channel, tokenHash]
    )
    await apply('_permanent_obs_overlay_links.sql')
    const expires = await db.query<{ permanent: boolean }>(
      "SELECT expires_at = 'infinity'::timestamptz AS permanent FROM private.obs_overlay_keys"
    )
    expect(expires.rows[0]?.permanent).toBe(true)
    await db.exec('SET ROLE vpn_sentry')
    getFoundationDatabase.mockReturnValue(
      Object.assign(
        async (parts: TemplateStringsArray, ...params: unknown[]) => {
          const query = parts.reduce(
            (text, part, index) => text + (index ? `$${index}` : '') + part,
            ''
          )
          return (await db.query(query, params)).rows
        },
        { json: (value: unknown) => value }
      )
    )

    await expect(requireObsKey(legacy)).resolves.toEqual({ channelId: channel, ownerId: owner })
    await expect(readObsAccess(owner, channel)).resolves.toEqual({ key: null, legacy: true })
    await expect(readObsAccess(other, channel)).resolves.toEqual({ key: null, legacy: false })
    await expect(rememberObsKey(other, channel, legacy)).rejects.toMatchObject({ statusCode: 404 })
    await expect(rememberObsKey(owner, channel, 'b'.repeat(43))).rejects.toMatchObject({
      statusCode: 404
    })
    await expect(rememberObsKey(owner, channel, legacy)).resolves.toEqual({
      key: legacy,
      legacy: false
    })
    await expect(readObsAccess(owner, channel)).resolves.toEqual({ key: legacy, legacy: false })
    await expect(requireObsKey(legacy)).resolves.toEqual({ channelId: channel, ownerId: owner })
    const { key } = await issueObsKey(owner, channel)
    expect(key).not.toBe(legacy)
    await expect(readObsAccess(owner, channel)).resolves.toEqual({ key, legacy: false })
    await expect(requireObsKey(legacy)).rejects.toMatchObject({ statusCode: 401 })
    await expect(rememberObsKey(owner, channel, legacy)).rejects.toMatchObject({ statusCode: 404 })
    await revokeObsKey(owner, channel)
    await expect(readObsAccess(owner, channel)).resolves.toEqual({ key: null, legacy: false })
    await expect(requireObsKey(key)).rejects.toMatchObject({ statusCode: 401 })
  } finally {
    vi.unstubAllEnvs()
    await db.close()
  }
}, 30000)
