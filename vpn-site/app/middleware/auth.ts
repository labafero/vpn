export default defineNuxtRouteMiddleware(async (to) => {
  // const origin = useRequestURL().origin
  // if (
  //   import.meta.client &&
  //   to.path === '/monitor/agente/conectar' &&
  //   typeof to.query.state === 'string'
  // )
  //   sessionStorage.setItem('vpn-pair-state', to.query.state)
  // const { data, error } = await useSupabaseClient().auth.getClaims()
  // if (error || !data?.claims?.sub || data.claims.is_anonymous)
  //   return navigateTo({ path: '/entrar', query: { return_to: origin + to.fullPath.split('#')[0] } })
})
