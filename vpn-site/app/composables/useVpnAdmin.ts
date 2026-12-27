export function useVpnAdmin() {
  const client = useSupabaseClient()
  const user = useSupabaseUser()
  return useAsyncData(
    () => `vpn-admin-${user.value?.sub ?? 'guest'}`,
    async () => {
      if (!user.value?.sub) return false
      const { data } = await client
        .from('user_roles')
        .select('role')
        .eq('user_id', user.value.sub)
        .maybeSingle()
      return data?.role === 'vpn_admin'
    }
  )
}
