export type VpnAppId = 'site' | 'news' | 'monitor'
export type VpnAppUrls = Record<VpnAppId, string>

export interface VpnAppLink {
  id: VpnAppId
  label: string
  href: string
  active: boolean
}

const APP_LABELS: Record<VpnAppId, string> = {
  site: 'Site',
  news: 'News',
  monitor: 'Monitor'
}

const DEVELOPMENT_URLS: VpnAppUrls = {
  site: 'http://localhost:3000',
  news: 'http://localhost:3001',
  monitor: 'http://localhost:3002'
}

const PRODUCTION_URLS: VpnAppUrls = {
  site: 'https://vpn.labafero.com',
  news: 'https://vpn.labafero.com/news',
  monitor: 'https://vpn.labafero.com/monitor'
}

function validateAppUrl(app: VpnAppId, value: string, environment: string): string {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error(`${app} must be an HTTP(S) URL.`)
  }

  const localHttp =
    environment === 'development' &&
    url.protocol === 'http:' &&
    ['127.0.0.1', 'localhost'].includes(url.hostname)
  const secureHttp = url.protocol === 'https:'
  const isSafeUrl = !url.search && !url.hash && !url.username && !url.password

  if ((!secureHttp && !localHttp) || !isSafeUrl) {
    throw new Error(`${app} must be an HTTP(S) URL.`)
  }

  return url.origin + url.pathname.replace(/\/$/, '')
}

export function resolveVpnAppUrls(
  environment: 'development' | 'production' | 'preview',
  overrides: Partial<VpnAppUrls> = {}
): VpnAppUrls {
  const defaults = environment === 'development' ? DEVELOPMENT_URLS : PRODUCTION_URLS

  return {
    site: validateAppUrl('site', overrides.site ?? defaults.site, environment),
    news: validateAppUrl('news', overrides.news ?? defaults.news, environment),
    monitor: validateAppUrl('monitor', overrides.monitor ?? defaults.monitor, environment)
  }
}

export function createVpnAppLinks(active: VpnAppId, urls: VpnAppUrls): VpnAppLink[] {
  return (['site', 'news', 'monitor'] as const).map((id) => ({
    id,
    label: APP_LABELS[id],
    href: urls[id],
    active: id === active
  }))
}
