import type { H3Event } from 'h3'
import { requireVpnUser } from './auth'
import { FoundationError } from './api-error'

export async function requirePhraseAdmin(event: H3Event) {
  const user = await requireVpnUser(event)
  if (user.role !== 'vpn_admin') throw new FoundationError(403)
}
