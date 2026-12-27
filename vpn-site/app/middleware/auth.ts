export default defineNuxtRouteMiddleware(async (to) => {
  const origin = useRequestURL().origin
  if (
    import.meta.client &&
    to.path === '/monitor/agente/conectar' &&
    typeof to.query.state === 'string'
  )
    sessionStorage.setItem('vpn-pair-state', to.query.state)
  const client = useSupabaseClient()
  const { data, error } = await client.auth.getClaims()
  if (error || !data?.claims?.sub || data.claims.is_anonymous)
    return navigateTo({ path: '/entrar', query: { return_to: origin + to.fullPath.split('#')[0] } })

  const userId = data.claims.sub
  const [role, owner] = await Promise.all([
    client.from('user_roles').select('role').eq('user_id', userId).maybeSingle(),
    client.from('news_owners').select('user_id').eq('user_id', userId).maybeSingle()
  ])
  to.meta.isVpnAdmin = !role.error && role.data?.role === 'vpn_admin'
  to.meta.isNewsOwner = !owner.error && owner.data?.user_id === userId
  if (to.meta.requiresVpnAdmin && !to.meta.isVpnAdmin)
    throw createError({ statusCode: 403, statusMessage: 'Acesso reservado à administração VPN' })
  if (to.meta.requiresNewsOwner && !to.meta.isNewsOwner)
    throw createError({ statusCode: 403, statusMessage: 'Acesso reservado ao proprietário' })
})
