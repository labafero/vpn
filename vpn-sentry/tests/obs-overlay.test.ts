import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, test, vi } from 'vitest'
import {
  issueObsKey,
  readObsAccess,
  resolveObsSource,
  selectObsChannel,
  requireObsKey,
  revokeObsKey
} from '../server/utils/obs-overlay'

const { getFoundationDatabase } = vi.hoisted(() => ({ getFoundationDatabase: vi.fn() }))
vi.mock('../server/utils/private-database', () => ({ getFoundationDatabase }))

const owner = '00000000-0000-0000-0000-000000000001'
const other = '00000000-0000-0000-0000-000000000002'
const channel = '00000000-0000-0000-0000-000000000003'
test('account token is independent of Twitch and reads only the selected connected channel', async () => {
  const db = new PGlite()
  vi.stubEnv('NUXT_TOKEN_ENCRYPTION_KEY', Buffer.alloc(32, 9).toString('base64'))
  vi.stubEnv('NUXT_TOKEN_KEY_VERSION', 'v1')
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE vpn_sentry;
      CREATE SCHEMA private;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      INSERT INTO auth.users VALUES ('${owner}'),('${other}');
      CREATE TABLE public.editorial_members(user_id uuid PRIMARY KEY);
      ALTER TABLE public.editorial_members ENABLE ROW LEVEL SECURITY;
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
    await apply('_account_overlay_tokens.sql')
    for (const role of ['anon', 'authenticated']) {
      const result = await db.query<{ allowed: boolean }>(
        `SELECT has_table_privilege('${role}', 'private.account_overlay_tokens', 'SELECT,INSERT,UPDATE,DELETE') AS allowed`
      )
      expect(result.rows[0]?.allowed).toBe(false)
    }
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

    const { key: independent } = await issueObsKey(other)
    expect(independent).toMatch(/^[A-Za-z0-9_-]{43}$/)
    await expect(resolveObsSource(independent!)).resolves.toEqual({
      ownerId: other,
      channelId: null,
      editorial: false
    })
    await expect(selectObsChannel(other, channel)).rejects.toMatchObject({ statusCode: 404 })
    await expect(requireObsKey(independent!)).rejects.toMatchObject({ statusCode: 401 })
    expect((await readObsAccess(owner)).key).toBeNull()
    const { key } = await issueObsKey(owner)
    expect(key).not.toBe(independent)
    await expect(requireObsKey(key!)).rejects.toMatchObject({ statusCode: 401 })
    expect((await readObsAccess(owner, channel)).key).toBeNull()
    await selectObsChannel(owner, channel)
    expect((await readObsAccess(owner, channel)).key).toBe(key)
    expect((await readObsAccess(owner, other)).key).toBeNull()
    await expect(requireObsKey(key!)).resolves.toEqual({ ownerId: owner, channelId: channel })
    await expect(requireObsKey(key!, other)).rejects.toMatchObject({ statusCode: 401 })
    await selectObsChannel(owner, null)
    await expect(requireObsKey(key!)).rejects.toMatchObject({ statusCode: 401 })
    await selectObsChannel(owner, channel)
    await db.exec(`RESET ROLE; INSERT INTO public.editorial_members VALUES ('${owner}');
      UPDATE public.provider_connections SET connected_at = now() + interval '1 second'; SET ROLE vpn_sentry`)
    await expect(resolveObsSource(key!)).resolves.toEqual({
      ownerId: owner,
      channelId: null,
      editorial: true
    })
    await expect(requireObsKey(key!)).rejects.toMatchObject({ statusCode: 401 })
    await db.exec(
      "RESET ROLE; UPDATE public.provider_connections SET status='revoked'; SET ROLE vpn_sentry"
    )
    await expect(selectObsChannel(owner, channel)).rejects.toMatchObject({ statusCode: 404 })
    const { key: replacement } = await issueObsKey(owner)
    expect(replacement).not.toBe(key)
    await expect(resolveObsSource(key!)).rejects.toMatchObject({ statusCode: 401 })
    await revokeObsKey(owner)
    await expect(resolveObsSource(replacement!)).rejects.toMatchObject({ statusCode: 401 })
    expect((await readObsAccess(other)).key).toBe(independent)
  } finally {
    vi.unstubAllEnvs()
    await db.close()
  }
}, 30000)
