import { defineEventHandler, setHeader } from 'h3'

// Service endpoint bootstrap for the optional local Windows companion.
export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  setHeader(event, 'Cache-Control', 'no-store')
  const sentryApiUrl = String(config.sentryUrl || '').replace(/\/$/, '')
  return {
    supabaseUrl: config.public.supabase.url,
    supabaseKey: config.public.supabase.key,
    sentryApiUrl
  }
})
