<script setup lang="ts">
import type { components, MonitoringChannel } from '@vpn/contracts'
import { obsLayouts } from '~/utils/obs-layouts'
import { fetchOpenverseGifs, type OpenverseGif } from '~/utils/openverse-gifs'

const { data, status, error, refresh } = useFetch<MonitoringChannel[]>('/api/sentry/channels')
const channels = computed(
  () => data.value?.filter((channel) => channel.connectionStatus === 'connected') || []
)
defineProps<{ access: components['schemas']['ObsOverlayAccess']; busy: boolean }>()
defineEmits<{ select: [channelId: string | null] }>()
const dataMode = ref(false)
const previewGif = shallowRef<OpenverseGif>()
onMounted(() => {
  void fetchOpenverseGifs()
    .then((gifs) => {
      if (gifs.length) previewGif.value = gifs[Math.floor(Math.random() * gifs.length)]
    })
    .catch(() => {})
})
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
            :model-value="access.channelId"
            :items="[
              { label: 'Sem canal', value: null },
              ...channels.map((channel) => ({ label: channel.login, value: channel.id }))
            ]"
            :disabled="busy || !access.key"
            class="min-w-44"
            @update:model-value="$emit('select', $event ?? null)"
          />
        </UFormField>
        <UCheckbox
          v-if="access.channelId"
          v-model="dataMode"
          label="Mostrar painel de dados"
        />
      </template>
      <UButton
        v-else
        to="/monitor/conexao"
        variant="outline"
      >
        Conectar Twitch
      </UButton>
    </div>
    <div class="divide-y divide-default">
      <ObsSource
        v-for="(item, model) in obsLayouts"
        :key="model"
        :label="item.label"
        :description="item.description"
        :slug="model"
        :credential="access.key"
        :disabled="!access.channelId || busy"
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
