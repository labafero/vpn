import type { H3Event } from 'h3'
import { expect, test, vi } from 'vitest'
import { requireVpnUser } from '../server/utils/auth'
import { requirePhraseAdmin } from '../server/utils/default-phrases'
import { getFoundationDatabase } from '../server/utils/private-database'

vi.mock('../server/utils/auth', () => ({ requireVpnUser: vi.fn() }))
vi.mock('../server/utils/private-database', () => ({ getFoundationDatabase: vi.fn() }))

test('rechecks the global admin role on every catalog request', async () => {
  const event = {} as H3Event
  vi.mocked(requireVpnUser)
    .mockResolvedValueOnce({ userId: 'owner', role: 'vpn_admin' })
    .mockResolvedValueOnce({ userId: 'owner', role: 'member' })
  await expect(requirePhraseAdmin(event)).resolves.toHaveProperty('list')
  await expect(requirePhraseAdmin(event)).rejects.toMatchObject({ statusCode: 403 })
  expect(getFoundationDatabase).toHaveBeenCalledTimes(1)
})
