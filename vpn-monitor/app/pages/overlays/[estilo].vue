<script setup lang="ts">
import type { components, ClipSubmissionList } from '@vpn/contracts'
import { isObsLayout, obsLayouts } from '~/utils/obs-layouts'

definePageMeta({
  layout: false,
  validate: (route) => isObsLayout(route.params.estilo)
})
const route = useRoute()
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
const activity = computed(() => {
  const detection = latestClip.value?.detections[0]
  if (detection && Math.floor(now.value / 7000) % 2 === 0) {
    return {
      label: 'Gatilho detectado',
      source: sourceLabels[detection.source],
      text: detection.phrase,
      time: formatTime(detection.startMs)
    }
  }
  if (latestClip.value)
    return { label: 'Último clipe', text: latestClip.value.title || latestClip.value.clipId }
  return undefined
})
const dataMode = computed(() => route.query.dados === '1')
const records = shallowRef<{ sessions?: OverlayFeed['sessions']; clips?: ClipSubmissionList }>({})
const pageError = ref(false)
const paging = ref(false)
let timer: ReturnType<typeof setInterval> | undefined
let refresh: ReturnType<typeof setTimeout> | undefined
let active = false

async function update() {
  try {
    const result = await $fetch<Feed>('/api/overlays/feed', {
      headers: { 'x-vpn-overlay-key': key.value }
    })
    if (active) feed.value = result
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
  paging.value = true
  try {
    const result = await $fetch<OverlayFeed>('/api/overlays/feed', {
      headers: { 'x-vpn-overlay-key': key.value },
      query: { [section]: cursor }
    })
    if (!feed.value) return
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
  void update()
})
onUnmounted(() => {
  active = false
  clearInterval(timer)
  clearTimeout(refresh)
})
</script>

<template>
  <main class="obs-stage">
    <ObsComposition
      :model="model"
      :channel="feed?.channel.login || 'VPN Monitor'"
      :status="displayStatus.label"
      :tone="displayStatus.tone"
      :title="selected?.title || latestClip?.title || 'VPN Monitor'"
      :category="selected?.category || ''"
      :elapsed="elapsed"
      :activity="activity"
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
