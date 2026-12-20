export interface AgentPairingPayload {
  state: string
  accessToken: string
  refreshToken: string
  channelId: string
  sentryApiUrl: string
  supabaseUrl: string
  supabaseKey: string
}

export function createLoopbackPairingRequest(
  payload: AgentPairingPayload
): RequestInit & { targetAddressSpace: 'loopback' } {
  return {
    method: 'POST',
    mode: 'cors',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    targetAddressSpace: 'loopback'
  }
}
