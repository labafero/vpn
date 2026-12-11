export type OpenverseGif = {
  id: string
  url: string
  title: string
  creator: string
  sourceUrl: string
  license: string
  licenseUrl: string
}

type OpenverseImage = {
  id: string
  url: string
  title?: string | null
  creator?: string | null
  foreign_landing_url: string
  license: string
  license_url: string
}

export async function fetchOpenverseGifs(signal?: AbortSignal): Promise<OpenverseGif[]> {
  const query = new URLSearchParams({
    q: 'meme',
    extension: 'gif',
    license: 'cc0,pdm,by',
    mature: 'false',
    page_size: '20'
  })
  const response = await fetch(`https://api.openverse.org/v1/images/?${query}`, {
    headers: { Accept: 'application/json' },
    signal
  })
  if (!response.ok) throw new Error(`Openverse returned ${response.status}`)

  const payload = (await response.json()) as { results?: OpenverseImage[] }
  return (payload.results || []).flatMap((image) => {
    try {
      const url = new URL(image.url)
      const sourceUrl = new URL(image.foreign_landing_url)
      const licenseUrl = new URL(image.license_url)
      if (
        url.protocol !== 'https:' ||
        sourceUrl.protocol !== 'https:' ||
        licenseUrl.protocol !== 'https:'
      )
        return []
      return [
        {
          id: image.id,
          url: url.href,
          title: image.title || '',
          creator: image.creator || '',
          sourceUrl: sourceUrl.href,
          license: image.license,
          licenseUrl: licenseUrl.href
        }
      ]
    } catch {
      return []
    }
  })
}
