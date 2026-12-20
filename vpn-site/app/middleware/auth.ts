export default defineNuxtRouteMiddleware(async (to) => {
  const origin = useRequestURL().origin
  const { data, error } = await useSupabaseClient().auth.getClaims()
  if (error || !data?.claims?.sub || data.claims.is_anonymous)
    return navigateTo({ path: '/entrar', query: { return_to: origin + to.fullPath.split('#')[0] } })
})
