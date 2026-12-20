export function edition(env: Record<string, string | undefined>) {
  const name = env.NUXT_PUBLIC_EDITION_NAME?.trim() || 'VPN Jornal'
  const color = env.NUXT_PUBLIC_EDITION_COLOR || 'red'
  if (!['red', 'blue', 'green', 'orange', 'violet'].includes(color))
    throw new Error('Cor editorial inválida')
  return { name, color }
}
