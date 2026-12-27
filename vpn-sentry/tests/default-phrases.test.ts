import type { H3Event } from 'h3'
import { expect, test, vi } from 'vitest'
import { requireVpnUser } from '../server/utils/auth'
import { requirePhraseAdmin } from '../server/utils/phrase-admin'
import { createDefaultPhraseService } from '../server/utils/default-phrases'

vi.mock('../server/utils/auth', () => ({ requireVpnUser: vi.fn() }))

test('rechecks the global admin role on every catalog request', async () => {
  const event = {} as H3Event
  vi.mocked(requireVpnUser)
    .mockResolvedValueOnce({ userId: 'owner', role: 'vpn_admin' })
    .mockResolvedValueOnce({ userId: 'owner', role: 'member' })
  await expect(requirePhraseAdmin(event)).resolves.toBeUndefined()
  await expect(requirePhraseAdmin(event)).rejects.toMatchObject({ statusCode: 403 })
})

test('passes only validated fields to the phrase repository', async () => {
  const repository = { list: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() }
  const service = createDefaultPhraseService(repository)
  for (const invalid of [
    null,
    [],
    {},
    { text: 3 },
    { text: '  ' },
    { text: '!!!' },
    { text: 'a'.repeat(201) },
    { text: 'vpn', id: 'other' }
  ]) {
    expect(() => service.create(invalid)).toThrowError(expect.objectContaining({ statusCode: 400 }))
    expect(() => service.update('id', invalid)).toThrowError(
      expect.objectContaining({ statusCode: 400 })
    )
  }
  expect(() => service.create({ text: 'vpn', enabled: true })).toThrowError(
    expect.objectContaining({ statusCode: 400 })
  )
  expect(() => service.update('id', { enabled: 'false' })).toThrowError(
    expect.objectContaining({ statusCode: 400 })
  )
  expect(repository.create).not.toHaveBeenCalled()
  expect(repository.update).not.toHaveBeenCalled()
  await service.create({ text: '  Cadê a VPN?  ' })
  expect(repository.create).toHaveBeenCalledWith('Cadê a VPN?')
  await service.update('id', { enabled: false })
  expect(repository.update).toHaveBeenCalledWith('id', { enabled: false })
  await service.update('id', { text: ' nova ', enabled: true })
  expect(repository.update).toHaveBeenCalledWith('id', { text: 'nova', enabled: true })
})
