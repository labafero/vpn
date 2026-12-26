import { createError, type H3Event, getHeader, getQuery, setHeader } from 'h3'

export async function overlayRequest(event: H3Event, endpoint: 'feed' | 'source') {
  setHeader(event, 'Cache-Control', 'no-store')
  setHeader(event, 'Referrer-Policy', 'no-referrer')
  const key = getHeader(event, 'x-vpn-overlay-key')
  if (!key || !/^[A-Za-z0-9_-]{43}$/.test(key)) throw createError({ statusCode: 401 })

  const config = useRuntimeConfig(event)
  if (!config.sentryUrl) throw createError({ statusCode: 503 })
  const url = new URL(`${config.sentryUrl.replace(/\/$/, '')}/overlays/${endpoint}`)
  const query = getQuery(event)
  for (const field of endpoint === 'feed' ? ['sessions', 'clips'] : []) {
    const cursor = query[field]
    if (cursor === undefined) continue
    if (typeof cursor !== 'string' || cursor.length > 512) throw createError({ statusCode: 400 })
    url.searchParams.set(field, cursor)
  }
  const headers: Record<string, string> = { 'x-vpn-overlay-key': key }
  if (config.sentryProtectionBypassSecret)
    headers['x-vercel-protection-bypass'] = config.sentryProtectionBypassSecret

  const response = await fetch(url, {
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(15000)
  }).catch(() => null)
  if (response?.status === 401) throw createError({ statusCode: 401 })
  if (response?.status === 400) throw createError({ statusCode: 400 })
  if (!response?.ok) throw createError({ statusCode: 503 })
  return response.json()
}
