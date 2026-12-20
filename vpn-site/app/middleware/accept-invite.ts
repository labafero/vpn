export default defineNuxtRouteMiddleware((to) => {
  if (typeof window !== 'undefined' && window.location.hash.startsWith('#token=')) {
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token')
    if (token) sessionStorage.setItem('vpn-pending-invite', token)
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${window.location.search}`
    )
  }
  if (!useSupabaseUser().value)
    return navigateTo({
      path: '/entrar',
      query: { return_to: useRequestURL().origin + to.fullPath.split('#')[0] }
    })
})
