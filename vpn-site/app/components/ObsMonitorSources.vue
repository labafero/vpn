<script setup lang="ts">
import type { components, MonitoringChannel } from '@vpn/contracts'
import { isObsLayout, obsLayouts } from '~/utils/obs-layouts'
import { fetchOpenverseGifs, type OpenverseGif } from '~/utils/openverse-gifs'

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
</script>

<template>
  <div class="space-y-4 pt-3">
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
        <UFormField label="Canal da Twitch">
          <USelect
            v-model="channelId"
            :items="channels.map((channel) => ({ label: channel.login, value: channel.id }))"
            :disabled="busy"
            class="min-w-44"
          />
        </UFormField>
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
        <UButton
          v-else-if="!access.key && !access.legacy"
          :loading="busy"
          @click="manage('POST')"
        >
          Gerar links
        </UButton>
        <UCheckbox
          v-if="access?.key"
          v-model="dataMode"
          label="Mostrar painel de dados"
        />
        <details
          v-if="access?.key || access?.legacy"
          class="w-full text-sm"
        >
          <summary class="cursor-pointer text-muted">Gerenciar links do canal</summary>
          <div class="flex flex-wrap gap-2 pt-2">
            <UButton
              variant="outline"
              :disabled="busy"
              @click="manage('POST')"
            >
              Substituir links
            </UButton>
            <UButton
              variant="ghost"
              color="error"
              :disabled="busy"
              @click="manage('DELETE')"
            >
              Desativar links
            </UButton>
          </div>
        </details>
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
      Use 1920 × 1080. Os links dão acesso de leitura aos dados do canal. Não os compartilhe.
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
    <div class="divide-y divide-default">
      <ObsSource
        v-for="(item, model) in obsLayouts"
        :key="model"
        :label="item.label"
        :description="item.description"
        :path="`/monitor/overlays/${model}`"
        :credential="access?.key ?? undefined"
        :disabled="!access?.key || busy"
        :query="dataMode ? { dados: '1' } : undefined"
      >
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
      </ObsSource>
    </div>
  </div>
</template>
