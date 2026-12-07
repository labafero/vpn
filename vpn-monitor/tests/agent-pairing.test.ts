import { expect, test } from 'vitest'
import { createLoopbackPairingRequest } from '../app/utils/agent-pairing'

test('targets the local pairing service as a loopback network request', () => {
  const payload = {
    state: 'one-time-state',
    accessToken: 'access-token',
    refreshToken: 'refresh-token',
    channelId: 'channel-id',
    sentryApiUrl: 'https://sentry.example/api/v1',
    supabaseUrl: 'https://supabase.example',
    supabaseKey: 'public-key'
  }

  const request = createLoopbackPairingRequest(payload)

  expect(request.targetAddressSpace).toBe('loopback')
  expect(request).toMatchObject({
    method: 'POST',
    mode: 'cors',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
})
