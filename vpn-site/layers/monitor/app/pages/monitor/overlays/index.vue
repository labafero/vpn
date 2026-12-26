<script setup lang="ts">
import { obsScenes, type ObsScene } from '~/utils/obs-scenes'
import type { components, MonitoringChannel } from '@vpn/contracts'
import { isObsLayout, obsLayouts, type ObsLayout } from '~/utils/obs-layouts'
import { fetchOpenverseGifs, type OpenverseGif } from '~/utils/openverse-gifs'

definePageMeta({ layout: 'dashboard', middleware: 'auth', colorMode: 'dark' })
useHead({ title: 'Overlays para OBS · VPN Monitor' })
const { data, status, error, refresh } = useFetch<MonitoringChannel[]>('/api/sentry/channels')
const channels = computed(
  () => data.value?.filter((channel) => channel.connectionStatus === 'connected') || []
)
const channelId = ref('')
watch(
  channels,
  (items) => {
    if (!items.some((channel) => channel.id === channelId.value))
      channelId.value = items[0]?.id || ''
  },
  { immediate: true }
)

const route = useRoute()
const group = computed(() =>
  route.query.grupo === 'news' || route.query.grupo === 'monitor' ? route.query.grupo : 'todos'
)
const groups = [
  { id: 'todos', label: 'Todos' },
  { id: 'monitor', label: 'Monitor' },
  { id: 'news', label: 'News' }
]

const origin = ref('')
const previewGif = shallowRef<OpenverseGif>()
onMounted(() => {
  origin.value = window.location.origin
  void fetchOpenverseGifs()
    .then((gifs) => {
      if (gifs.length) previewGif.value = gifs[Math.floor(Math.random() * gifs.length)]
    })
    .catch(() => {})
})
type OverlayAccess = components['schemas']['ObsOverlayAccess']
const access = shallowRef<OverlayAccess>()
const busy = ref(false)
const feedback = ref('')
const dataMode = ref(false)
const savedUrl = ref('')
const accessError = ref(false)
const accessReload = ref(0)

watch(
  [origin, channelId, accessReload],
  async ([currentOrigin, channel], _, onCleanup) => {
    access.value = undefined
    accessError.value = false
    savedUrl.value = ''
    feedback.value = ''
    if (!currentOrigin || !channel) return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    try {
      const result = await $fetch<OverlayAccess>(`/api/sentry/overlays/${channel}`, {
        signal: controller.signal
      })
      if (!controller.signal.aborted) access.value = result
    } catch {
      if (!controller.signal.aborted) accessError.value = true
    }
  },
  { immediate: true }
)

async function manage(method: 'POST' | 'PUT' | 'DELETE') {
  if (!channelId.value || busy.value || !access.value) return
  const existing = Boolean(access.value.key || access.value.legacy)
  if (
    method === 'POST' &&
    existing &&
    !window.confirm('Substituir os links? Você precisará atualizar a fonte no OBS.')
  )
    return
  if (method === 'DELETE' && !window.confirm('Desativar os links usados no OBS?')) return

  let key: string | undefined
  if (method === 'PUT') {
    try {
      const url = new URL(savedUrl.value.trim())
      const style = url.pathname.match(/^\/(?:monitor\/)?overlays\/([^/]+)$/)?.[1]
      if (!/^https?:$/.test(url.protocol) || !isObsLayout(style)) throw new Error('overlay')
      key = url.hash.slice(1)
      if (!/^[A-Za-z0-9_-]{43}$/.test(key)) throw new Error('key')
    } catch {
      feedback.value = 'Cole o endereço completo da fonte que está no OBS.'
      return
    }
  }

  busy.value = true
  feedback.value = ''
  const channel = channelId.value
  try {
    const response = await $fetch<OverlayAccess>(`/api/sentry/overlays/${channel}`, {
      method,
      headers: { 'x-vpn-csrf': '1' },
      body: key ? { key } : undefined
    })
    if (channel !== channelId.value) return
    access.value = method === 'DELETE' ? { key: null, legacy: false } : response
    savedUrl.value = ''
    feedback.value = method === 'DELETE' ? 'Links desativados.' : 'Links prontos para o OBS.'
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode
    feedback.value =
      method === 'PUT' && statusCode === 404
        ? 'Esse link não corresponde à chave ativa deste canal. Confira a fonte no OBS.'
        : 'Não foi possível atualizar os links. Tente novamente.'
  } finally {
    busy.value = false
  }
}

function overlayUrl(model: ObsLayout) {
  if (!access.value?.key || !origin.value) return ''
  const url = new URL(`/monitor/overlays/${model}`, origin.value)
  if (dataMode.value) url.searchParams.set('dados', '1')
  url.hash = access.value.key
  return url.href
}

async function copy(model: ObsLayout) {
  try {
    await navigator.clipboard.writeText(overlayUrl(model))
    feedback.value = `Link de ${obsLayouts[model].label} copiado.`
  } catch {
    feedback.value = 'Selecione e copie o endereço no campo abaixo.'
  }
}

const sceneFeedback = ref<Record<string, string>>({})
function sceneUrl(scene: ObsScene) {
  return `${origin.value}/monitor/cenas/${scene.slug}`
}
async function copyScene(scene: ObsScene) {
  sceneFeedback.value = {}
  try {
    await navigator.clipboard.writeText(sceneUrl(scene))
    sceneFeedback.value[scene.slug] = `Link de “${scene.label}” copiado.`
  } catch {
    sceneFeedback.value[scene.slug] = `Copie o link manualmente: ${sceneUrl(scene)}`
  }
}
</script>

<template>
  <main class="mx-auto max-w-7xl space-y-7 px-4 py-10 sm:px-8">
    <header class="space-y-2">
      <UButton
        to="/monitor"
        icon="i-lucide-arrow-left"
        variant="ghost"
      >
        Monitor
      </UButton>
      <h1 class="text-3xl font-semibold">Overlays para OBS</h1>
    </header>
    <nav
      aria-label="Filtrar overlays"
      class="flex gap-2"
    >
      <UButton
        v-for="item in groups"
        :key="item.id"
        :to="{ path: '/monitor/overlays', query: item.id === 'todos' ? {} : { grupo: item.id } }"
        :variant="group === item.id ? 'solid' : 'outline'"
        :aria-current="group === item.id ? 'page' : undefined"
      >
        {{ item.label }}
      </UButton>
    </nav>
    <ObsNewsSources v-if="group !== 'monitor'" />
    <template v-if="group !== 'news'">
      <section
        class="space-y-3"
        aria-labelledby="scenes"
      >
        <h2
          id="scenes"
          class="text-xl font-semibold"
        >
          Cenas animadas
        </h2>
        <p class="text-muted">
          Use o tamanho da transmissão na Fonte de Navegador do OBS, como 1920 × 1080 (16:9) ou 2560
          × 1080 (ultrawide). As cenas se ajustam à fonte e se repetem automaticamente.
        </p>
        <div class="grid gap-5 md:grid-cols-2">
          <article
            v-for="scene in obsScenes"
            :key="scene.slug"
            class="space-y-2"
          >
            <a
              class="block"
              :href="sceneUrl(scene)"
              target="_blank"
              rel="noopener"
              :aria-label="`Abrir cena em nova aba: ${scene.label}`"
            >
              <ObsSceneArt
                :scene="scene"
                class="preview rounded-lg"
              />
            </a>
            <div class="flex items-center justify-between gap-2">
              <h3 class="font-medium">{{ scene.label }}</h3>
              <UButton
                icon="i-lucide-copy"
                variant="outline"
                :disabled="!origin"
                @click="copyScene(scene)"
              >
                Copiar link
              </UButton>
            </div>
            <p
              role="status"
              class="break-all text-sm"
            >
              {{ sceneFeedback[scene.slug] }}
            </p>
          </article>
        </div>
      </section>
      <h2 class="text-xl font-semibold">Monitor · Overlays do canal</h2>
      <p class="text-muted">
        Use uma Fonte de Navegador de 1920 × 1080 sobre a captura de 2560 × 1080.
      </p>
      <div class="flex flex-wrap items-end gap-3">
        <p
          v-if="status === 'pending'"
          role="status"
        >
          Carregando canais…
        </p>
        <UButton
          v-else-if="error"
          variant="outline"
          @click="refresh()"
        >
          Recarregar canais
        </UButton>
        <template v-else-if="channels.length">
          <label class="grid gap-1 text-sm">
            Canal da Twitch
            <select
              v-model="channelId"
              :disabled="busy"
              class="rounded-md border border-default bg-elevated p-2"
            >
              <option
                v-for="channel in channels"
                :key="channel.id"
                :value="channel.id"
              >
                {{ channel.login }}
              </option>
            </select>
          </label>
          <UButton
            v-if="accessError"
            variant="outline"
            @click="accessReload++"
          >
            Recarregar links
          </UButton>
          <p
            v-else-if="!access"
            role="status"
          >
            Buscando links…
          </p>
          <template v-else>
            <UButton
              :disabled="busy"
              :variant="access.key || access.legacy ? 'outline' : 'solid'"
              @click="manage('POST')"
            >
              {{ access.key || access.legacy ? 'Substituir links' : 'Gerar links' }}
            </UButton>
            <UButton
              v-if="access.key || access.legacy"
              :disabled="busy"
              variant="ghost"
              @click="manage('DELETE')"
            >
              Desativar links
            </UButton>
          </template>
          <label class="flex items-center gap-2 p-2 text-sm">
            <input
              v-model="dataMode"
              type="checkbox"
            />
            Mostrar painel de dados na fonte
          </label>
        </template>
        <UButton
          v-else
          to="/monitor/conexao"
          variant="outline"
        >
          Conectar Twitch para gerar links
        </UButton>
      </div>
      <p class="text-sm text-muted">
        Use os mesmos links no OBS até substituir ou desativar. Eles dão acesso de leitura aos dados
        do canal.
      </p>
      <form
        v-if="access?.legacy"
        class="max-w-xl space-y-2"
        @submit.prevent="manage('PUT')"
      >
        <p class="text-sm text-muted">
          Já existe um link ativo. Cole a URL que você usa no OBS para voltar a abrir e copiar os
          mesmos endereços aqui.
        </p>
        <UInput
          v-model="savedUrl"
          type="password"
          autocomplete="off"
          aria-label="Endereço salvo no OBS"
          placeholder="Cole o endereço salvo no OBS"
          class="w-full"
          required
          :disabled="busy"
        />
        <UButton
          type="submit"
          :disabled="busy || !savedUrl.trim()"
        >
          Salvar link existente
        </UButton>
      </form>
      <p
        v-if="feedback"
        role="status"
        class="text-sm"
      >
        {{ feedback }}
      </p>
      <div class="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <section
          v-for="(item, model) in obsLayouts"
          :key="model"
          class="overflow-hidden rounded-lg border border-default bg-elevated"
        >
          <div class="aspect-video bg-zinc-700">
            <ObsComposition
              :model="model"
              channel="Canal de exemplo"
              status="Ao vivo"
              tone="live"
              title="Patrulha noturna"
              category="Grand Theft Auto V"
              elapsed="01:24:38"
              clock="23:41:08 UTC"
              clip="Abordagem"
              :article="{ title: 'Prefeitura anuncia mudanças no trânsito', cidade: 'Neon' }"
              :gif="model === 'handcam-gif' ? previewGif : undefined"
            />
          </div>
          <div class="space-y-2 p-4">
            <h2 class="font-semibold">{{ item.label }}</h2>
            <p class="text-sm text-muted">{{ item.description }}</p>
            <div
              v-if="access?.key"
              class="grid gap-2"
            >
              <UInput
                :model-value="overlayUrl(model)"
                readonly
                :aria-label="`Link OBS: ${item.label}`"
              />
              <div class="flex gap-2">
                <UButton
                  size="sm"
                  @click="copy(model)"
                >
                  Copiar link
                </UButton>
                <UButton
                  size="sm"
                  variant="ghost"
                  :to="overlayUrl(model)"
                  external
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir fonte
                </UButton>
              </div>
            </div>
          </div>
        </section>
      </div>
    </template>
  </main>
</template>
