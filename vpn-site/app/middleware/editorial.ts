export default defineNuxtRouteMiddleware(async (to) => {
  if (!useSupabaseUser().value) return navigateTo('/entrar')
  const db = useSupabaseClient()
  const { data: member } = await db.from('news_team').select('city').limit(1)
  if (member?.length && to.path === '/news') return navigateTo('/news/pautas')
  const { refresh } = useEditorialAccess()
  if (!(await refresh())) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Acesso restrito à equipe autorizada da redação'
    })
  }
})
