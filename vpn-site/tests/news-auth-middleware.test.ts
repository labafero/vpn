import { beforeEach, expect, test, vi } from 'vitest'

let user: { id: string } | null = null
let hasEditorialAccess = false
let result: { data: { claims: { sub: string; is_anonymous?: boolean } | null }; error: unknown }
let ready: Promise<void>
const navigate = vi.fn(
  (target: { path: string; query: Record<string, string> }) =>
    'https://vpn.labafero.com' + target.path + '?' + new URLSearchParams(target.query)
)
vi.stubGlobal('defineNuxtRouteMiddleware', (handler: unknown) => handler)
vi.stubGlobal('useSupabaseUser', () => ({ value: user }))
vi.stubGlobal('useSupabaseClient', () => ({
  from: () => ({
    select: () => ({
      eq: () => ({ maybeSingle: async () => ({ data: null }) }),
      limit: async () => ({ data: [] })
    })
  }),
  auth: {
    getClaims: async () => {
      await ready
      return result
    }
  }
}))
vi.stubGlobal('useRuntimeConfig', () => ({ public: { vpnAuthUrl: 'https://vpn.labafero.com' } }))
vi.stubGlobal('useRequestURL', () => new URL('https://vpn.labafero.com/news'))
vi.stubGlobal('useEditorialAccess', () => ({ refresh: async () => hasEditorialAccess }))
vi.stubGlobal('navigateTo', navigate)
vi.stubGlobal('createError', (options: { statusCode: number; statusMessage: string }) =>
  Object.assign(new Error(options.statusMessage), options)
)
const { default: authMiddleware } = await import('../app/middleware/auth')
const { default: editorialMiddleware } = await import('../app/middleware/editorial')

beforeEach(() => {
  user = null
  hasEditorialAccess = false
  result = { data: { claims: { sub: 'verified-user' } }, error: null }
  ready = Promise.resolve()
  navigate.mockClear()
})

test('navigation waits for verified claims when reactive user is still empty after sign-in', async () => {
  let release!: () => void
  ready = new Promise((resolve) => {
    release = resolve
  })
  const pending = authMiddleware({ meta: {}, fullPath: '/news' } as never, {} as never)
  release()
  expect(await pending).toBeUndefined()
})

test('anonymous requests return to central sign-in with their route and query', async () => {
  result = { data: { claims: null }, error: new Error('invalid session') }
  const url = String(
    await authMiddleware(
      { meta: {}, fullPath: '/news/novo?cidade=vilavelha' } as never,
      {} as never
    )
  )
  const redirect = new URL(url)

  expect(redirect.origin).toBe('https://vpn.labafero.com')
  expect(redirect.pathname).toBe('/entrar')
  expect(redirect.searchParams.get('return_to')).toBe(
    'https://vpn.labafero.com/news/novo?cidade=vilavelha'
  )
  expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ path: '/entrar' }))
})

test('an authenticated user without editorial membership still receives 403', async () => {
  user = { id: 'regular-user' }
  hasEditorialAccess = false

  await expect(editorialMiddleware({} as never, {} as never)).rejects.toMatchObject({
    statusCode: 403,
    statusMessage: 'Acesso restrito à equipe autorizada da redação'
  })
  expect(navigate).not.toHaveBeenCalled()
})

test('an editorial member passes the editorial gate', async () => {
  user = { id: 'editor-user' }
  hasEditorialAccess = true

  await expect(editorialMiddleware({} as never, {} as never)).resolves.toBeUndefined()
})
