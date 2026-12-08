<script setup lang="ts">
import type { components, MonitoringChannel } from '@vpn/contracts'
import { obsLayouts, type ObsLayout } from '~/utils/obs-layouts'

definePageMeta({ middleware: 'auth', colorMode: 'dark' })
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

const origin = ref('')
onMounted(() => {
  origin.value = window.location.origin
})
type OverlayAccess = components['schemas']['ObsOverlayAccess']
const access = shallowRef<OverlayAccess>()
const busy = ref(false)
const feedback = ref('')
const dataMode = ref(false)
watch(channelId, () => {
  access.value = undefined
})

async function manage(method: 'POST' | 'DELETE') {
  if (!channelId.value || busy.value) return
  busy.value = true
  feedback.value = ''
  const channel = channelId.value
  try {
    const response = await $fetch<OverlayAccess>(`/api/sentry/overlays/${channel}`, {
      method,
      headers: { 'x-vpn-csrf': '1' }
    })
    if (channel !== channelId.value) return
    access.value = method === 'POST' ? response : undefined
    feedback.value = method === 'POST' ? 'Links prontos para o OBS.' : 'Links desativados.'
  } catch {
    feedback.value = 'Não foi possível atualizar os links. Tente novamente.'
  } finally {
    busy.value = false
  }
}

function overlayUrl(model: ObsLayout) {
  if (!access.value || !origin.value) return ''
  const url = new URL(`/overlays/${model}`, origin.value)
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
</script>

<template>
  <main class="mx-auto max-w-7xl space-y-7 px-4 py-10 sm:px-8">
    <header class="space-y-2">
      <UButton
        to="/"
        icon="i-lucide-arrow-left"
        variant="ghost"
      >
        Monitor
      </UButton>
      <h1 class="text-3xl font-semibold">Overlays para OBS</h1>
      <p class="text-muted">
        Use uma Fonte de Navegador de 1920 × 1080 sobre a captura de 2560 × 1080.
      </p>
    </header>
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
          :loading="busy"
          @click="manage('POST')"
        >
          Gerar novos links
        </UButton>
        <UButton
          :disabled="busy"
          variant="ghost"
          @click="manage('DELETE')"
        >
          Desativar links
        </UButton>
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
        to="/conexao"
        variant="outline"
      >
        Conectar Twitch para gerar links
      </UButton>
    </div>
    <p class="text-sm text-muted">
      Cada link dá acesso de leitura aos dados do canal. Gerar novos links substitui os anteriores.
    </p>
    <p
      v-if="feedback"
      role="status"
      class="text-sm"
    >
      {{ feedback }}
    </p>
    <div class="grid gap-5 lg:grid-cols-3">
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
            :activity="{ label: 'Último clipe', text: 'Abordagem' }"
          />
        </div>
        <div class="space-y-2 p-4">
          <h2 class="font-semibold">{{ item.label }}</h2>
          <p class="text-sm text-muted">{{ item.description }}</p>
          <div
            v-if="access"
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
  </main>
</template>
