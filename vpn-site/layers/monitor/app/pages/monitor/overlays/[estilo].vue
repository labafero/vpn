<script setup lang="ts">
import type { components, ClipSubmissionList } from '@vpn/contracts'
import type { Database } from '@vpn/database'
import { isObsLayout, obsLayouts } from '~/utils/obs-layouts'
import { fetchOpenverseGifs, type OpenverseGif } from '~/utils/openverse-gifs'

definePageMeta({
  path: '/overlays/:estilo',
  layout: false,
  validate: (route) => isObsLayout(route.params.estilo)
})
const route = useRoute()
const supabase = useSupabaseClient<Database>()
const articles = shallowRef<
  Pick<Database['public']['Tables']['posts']['Row'], 'id' | 'title' | 'cidade'>[]
>([])
const articleIndex = ref(0)
const article = computed(() => articles.value[articleIndex.value])
const model = computed(() => (isObsLayout(route.params.estilo) ? route.params.estilo : 'handcam'))
useHead({
  title: () => `${obsLayouts[model.value].label} · VPN Sentry`,
  meta: [
    { name: 'robots', content: 'noindex, nofollow' },
    { name: 'referrer', content: 'no-referrer' }
  ]
})

type OverlayFeed = components['schemas']['ObsOverlayFeed']
type Feed = Required<OverlayFeed>
const feed = shallowRef<Feed>()
const connection = ref<'pending' | 'error'>('pending')
const status = ref('Conectando')
const now = ref(0)
const key = ref('')
const clock = computed(() => {
  if (now.value) return `${new Date(now.value).toISOString().slice(11, 19)} UTC`
  return undefined
})
const selected = computed(() => feed.value?.sessions.items.find((item) => !item.endedAt))
const live = computed(() => Boolean(selected.value && feed.value?.channel.monitoringEnabled))
const latestClip = computed(() => feed.value?.clips.items[0])
const elapsed = computed(() => {
  if (!live.value || !selected.value) return '—'
  return formatTime(now.value - Date.parse(selected.value.startedAt))
})
function formatTime(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000))
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((unit) => String(unit).padStart(2, '0'))
    .join(':')
}
const displayStatus = computed(() => {
  if (!feed.value) return { label: status.value, tone: connection.value }
  if (live.value) return { label: 'Ao vivo', tone: 'live' } as const
  if (!feed.value.channel.monitoringEnabled)
    return { label: 'Monitoramento pausado', tone: 'offline' } as const
  if (feed.value.channel.subscriptionStatus === 'error')
    return { label: 'Falha no monitoramento', tone: 'error' } as const
  if (feed.value.channel.subscriptionStatus !== 'enabled')
    return { label: 'Aguardando sinal', tone: 'pending' } as const
  return { label: 'Fora do ar', tone: 'offline' } as const
})
const sourceLabels = {
  local_whisper: 'Whisper local',
  captions: 'Legendas Twitch',
  openai: 'OpenAI'
} as const
const detection = computed(() => {
  const item = latestClip.value?.detections[0]
  if (!item) return undefined
  return { text: item.phrase, source: sourceLabels[item.source], time: formatTime(item.startMs) }
})
const dataMode = computed(() => route.query.dados === '1')
const gif = shallowRef<OpenverseGif>()
const gifPool = shallowRef<OpenverseGif[]>([])
const failedGifs = new Set<string>()
const records = shallowRef<{ sessions?: OverlayFeed['sessions']; clips?: ClipSubmissionList }>({})
const pageError = ref(false)
const paging = ref(false)
let timer: ReturnType<typeof setInterval> | undefined
let refresh: ReturnType<typeof setTimeout> | undefined
let newsRefresh: ReturnType<typeof setTimeout> | undefined
let rotation: ReturnType<typeof setInterval> | undefined
let gifRotation: ReturnType<typeof setInterval> | undefined
const newsRequest = new AbortController()
const gifRequest = new AbortController()
let active = false

function showRandomGif() {
  const candidates = gifPool.value.filter(
    (item) => item.id !== gif.value?.id && !failedGifs.has(item.id)
  )
  if (!candidates.length) {
    gif.value = undefined
    return
  }
  gif.value = candidates[Math.floor(Math.random() * candidates.length)]
}

function skipFailedGif(id: string) {
  failedGifs.add(id)
  if (gif.value?.id === id) showRandomGif()
}

async function loadGifs() {
  try {
    const items = await fetchOpenverseGifs(gifRequest.signal)
    if (!active) return
    gifPool.value = items
    showRandomGif()
    if (items.length > 1) gifRotation = setInterval(showRandomGif, 45000)
  } catch {
    // A falha da busca não interrompe os demais dados do overlay.
  }
}

async function updateNews() {
  try {
    const { data } = await supabase
      .from('posts')
      .select('id,title,cidade')
      .lte('published_at', new Date().toISOString())
      .order('published_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(12)
      .abortSignal(newsRequest.signal)
    if (!active || !data) return
    const currentId = article.value?.id
    articleIndex.value = Math.max(
      0,
      data.findIndex((post) => post.id === currentId)
    )
    articles.value = data
  } catch {
    // Keep the last headlines while the editorial feed reconnects.
  } finally {
    if (active) newsRefresh = setTimeout(() => void updateNews(), 60000)
  }
}

async function update() {
  try {
    const result = await $fetch<Feed>('/api/overlays/feed', {
      headers: { 'x-vpn-overlay-key': key.value }
    })
    if (active) {
      if (feed.value?.channel.id !== result.channel.id) records.value = {}
      feed.value = result
    }
  } catch (error) {
    feed.value = undefined
    records.value = {}
    const response = error as { statusCode?: number }
    connection.value = 'error'
    status.value = response.statusCode === 401 ? 'Link inválido ou expirado' : 'Sinal indisponível'
  } finally {
    if (active) refresh = setTimeout(update, 15000)
  }
}

async function loadMore(section: 'sessions' | 'clips') {
  const cursor = (records.value[section] || feed.value?.[section])?.nextCursor
  if (!cursor || paging.value) return
  pageError.value = false
  const channelId = feed.value?.channel.id
  paging.value = true
  try {
    const result = await $fetch<OverlayFeed>('/api/overlays/feed', {
      headers: { 'x-vpn-overlay-key': key.value },
      query: { [section]: cursor }
    })
    if (!feed.value || channelId !== feed.value.channel.id) return
    const sessions = records.value.sessions || feed.value.sessions
    const clips = records.value.clips || feed.value.clips
    if (result.sessions)
      records.value = {
        ...records.value,
        sessions: {
          items: [...sessions.items, ...result.sessions.items],
          nextCursor: result.sessions.nextCursor
        }
      }
    if (result.clips)
      records.value = {
        ...records.value,
        clips: {
          items: [...clips.items, ...result.clips.items],
          nextCursor: result.clips.nextCursor
        }
      }
  } catch {
    pageError.value = true
  } finally {
    paging.value = false
  }
}

onMounted(() => {
  key.value = window.location.hash.slice(1)
  if (!/^[A-Za-z0-9_-]{43}$/.test(key.value)) {
    connection.value = 'error'
    status.value = 'Informe um link do OBS'
    return
  }
  active = true
  now.value = Date.now()
  timer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
  rotation = setInterval(() => {
    if (articles.value.length > 1)
      articleIndex.value = (articleIndex.value + 1) % articles.value.length
  }, 8000)
  void updateNews()
  void update()
  if (model.value === 'handcam-gif') void loadGifs()
})
onUnmounted(() => {
  active = false
  clearInterval(timer)
  clearTimeout(refresh)
  clearTimeout(newsRefresh)
  clearInterval(rotation)
  clearInterval(gifRotation)
  newsRequest.abort()
  gifRequest.abort()
})
</script>

<template>
  <main class="obs-stage">
    <ObsComposition
      :model="model"
      :channel="feed?.channel.login || 'VPN Monitor'"
      :status="displayStatus.label"
      :tone="displayStatus.tone"
      :title="live ? selected?.title || '' : ''"
      :category="live ? selected?.category || '' : ''"
      :elapsed="elapsed"
      :clock="clock"
      :clip="latestClip?.title || latestClip?.clipId"
      :detection="detection"
      :article="article"
      :gif="gif"
      @gif-error="skipFailedGif"
    />
    <aside
      v-if="dataMode && feed"
      class="obs-data"
    >
      <details>
        <summary>Canal, consentimentos e gatilhos</summary>
        <pre>{{
          JSON.stringify(
            { channel: feed.channel, clipConsent: feed.clipConsent, triggers: feed.triggers },
            null,
            2
          )
        }}</pre>
      </details>
      <details
        v-for="section in ['sessions', 'clips'] as const"
        :key="section"
      >
        <summary>{{ section === 'sessions' ? 'Sessões' : 'Clipes e detecções' }}</summary>
        <details
          v-for="record in (records[section] || feed[section]).items"
          :key="record.id"
        >
          <summary>{{ record.title || record.id }}</summary>
          <pre>{{ JSON.stringify(record, null, 2) }}</pre>
        </details>
        <button
          v-if="(records[section] || feed[section]).nextCursor"
          type="button"
          :disabled="paging"
          @click="loadMore(section)"
        >
          Carregar mais
        </button>
      </details>
      <p
        v-if="pageError"
        role="alert"
      >
        Não foi possível carregar mais registros.
      </p>
    </aside>
  </main>
</template>

<style>
html:has(.obs-stage),
body:has(.obs-stage) {
  background: transparent !important;
  overflow: hidden;
}
</style>

<style scoped>
.obs-stage {
  position: fixed;
  inset: 0;
  overflow: hidden;
}
.obs-data {
  position: absolute;
  top: 13%;
  left: 3%;
  width: min(44rem, 90%);
  max-height: 68%;
  overflow: auto;
  border: 1px solid #67e8f9;
  background: #05090c;
  padding: 1rem;
  color: white;
}
.obs-data summary,
.obs-data button {
  cursor: pointer;
}
.obs-data details details {
  margin-left: 1rem;
}
.obs-data pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
