import { beforeEach, expect, test, vi } from 'vitest'

let result: { data: { claims: { sub: string; is_anonymous?: boolean } | null }; error: unknown }
vi.stubGlobal('useRequestURL', () => new URL('https://vpn.labafero.com'))
let ready: Promise<void>
const navigate = vi.fn(
  (target: { path: string; query: Record<string, string> }) =>
    'https://vpn.labafero.com' + target.path + '?' + new URLSearchParams(target.query)
)
vi.stubGlobal('defineNuxtRouteMiddleware', (handler: unknown) => handler)
vi.stubGlobal('useSupabaseUser', () => ({ value: null }))
vi.stubGlobal('useRuntimeConfig', () => ({
  public: {
    vpnAuthUrl: 'https://vpn.labafero.com',
    vpnAppUrls: { monitor: 'https://vpn.labafero.com' }
  }
}))
const lookup = vi.fn()
vi.stubGlobal('createError', (options: object) => Object.assign(new Error(), options))
vi.stubGlobal('useSupabaseClient', () => ({
  from: (table: string) => ({
    select: () => ({ eq: (_key: string, id: string) => ({ maybeSingle: () => lookup(table, id) }) })
  }),
  auth: {
    getClaims: async () => {
      await ready
      return result
    }
  }
}))
vi.stubGlobal('navigateTo', navigate)
const { default: middleware } = await import('../app/middleware/auth')

beforeEach(() => {
  result = { data: { claims: { sub: 'verified-user' } }, error: null }
  ready = Promise.resolve()
  navigate.mockClear()
  lookup.mockReset().mockResolvedValue({ data: null })
})

test('navigation waits for verified claims when reactive user is still empty after sign-in', async () => {
  let release!: () => void
  ready = new Promise((resolve) => {
    release = resolve
  })
  const pending = middleware(
    { meta: {}, fullPath: '/monitor/conexao?tab=clips' } as never,
    {} as never
  )
  release()
  expect(await pending).toBeUndefined()
})

test('missing claims return to central sign-in with the full local route and query', async () => {
  result = { data: { claims: null }, error: new Error('invalid session') }
  const url = String(
    await middleware(
      { meta: {}, fullPath: '/monitor/sessoes/session-1?tab=clips' } as never,
      {} as never
    )
  )
  const redirect = new URL(url)

  expect(redirect.origin).toBe('https://vpn.labafero.com')
  expect(redirect.pathname).toBe('/entrar')
  expect(redirect.searchParams.get('return_to')).toBe(
    'https://vpn.labafero.com/monitor/sessoes/session-1?tab=clips'
  )
  expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ path: '/entrar' }))
})

test('anonymous claims do not open the private interface', async () => {
  result.data.claims!.is_anonymous = true
  const url = String(
    await middleware({ meta: {}, fullPath: '/monitor/conexao' } as never, {} as never)
  )
  expect(new URL(url).searchParams.get('return_to')).toBe(
    'https://vpn.labafero.com/monitor/conexao'
  )
})

test('checks both permissions independently on every navigation', async () => {
  const admin = { fullPath: '/admin/frases', meta: { requiresVpnAdmin: true } }
  const team = { fullPath: '/news/equipe', meta: { requiresNewsOwner: true } }
  lookup.mockImplementation((table, id) => ({
    data: table === 'news_owners' ? { user_id: id } : null
  }))
  await expect(middleware(team as never, {} as never)).resolves.toBeUndefined()
  expect(team.meta).toMatchObject({ isNewsOwner: true, isVpnAdmin: false })
  await expect(middleware(admin as never, {} as never)).rejects.toMatchObject({ statusCode: 403 })
  lookup.mockImplementation((table) => ({
    data: table === 'user_roles' ? { role: 'vpn_admin' } : null
  }))
  await expect(middleware(admin as never, {} as never)).resolves.toBeUndefined()
  expect(admin.meta).toMatchObject({ isNewsOwner: false, isVpnAdmin: true })
  await expect(middleware(team as never, {} as never)).rejects.toMatchObject({ statusCode: 403 })
  lookup.mockResolvedValue({ data: null, error: new Error('unavailable') })
  await expect(middleware(admin as never, {} as never)).rejects.toMatchObject({ statusCode: 403 })
  expect(admin.meta).toMatchObject({ isVpnAdmin: false })
  expect(lookup).toHaveBeenCalledWith('user_roles', 'verified-user')
})
