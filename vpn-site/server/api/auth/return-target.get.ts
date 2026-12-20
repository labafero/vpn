import { getRequestURL } from 'h3'
import { resolveAuthReturnTarget } from '../../../app/utils/auth-actions'

export default defineEventHandler((event) => {
  const query = getQuery(event)
  const siteOrigin = new URL(useRuntimeConfig(event).public.vpnAppUrls.site).origin
  const previewOrigin =
    process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : null
  const origin =
    previewOrigin && previewOrigin === getRequestURL(event).origin ? previewOrigin : siteOrigin

  return {
    returnTo: resolveAuthReturnTarget(
      typeof query.return_to === 'string' ? query.return_to : null,
      origin
    )
  }
})
