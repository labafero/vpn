<script setup lang="ts">
import type { components } from '@vpn/contracts'
import { obsScenes } from '~/utils/obs-scenes'

definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Overlays para OBS' })
type Access = components['schemas']['ObsOverlayAccess']
const { data: access, status, error, refresh } = useFetch<Access>('/api/sentry/overlays/access')
const busy = ref(false)
const toast = useToast()
async function manage(method: 'POST' | 'DELETE' | 'PUT', channelId?: string | null) {
  if (busy.value || !access.value) return
  if (
    method === 'POST' &&
    access.value.key &&
    !window.confirm('Substituir o token? Atualize todas as fontes no OBS depois da troca.')
  )
    return
  if (
    method === 'DELETE' &&
    !window.confirm('Revogar o token e desativar todas as fontes da conta?')
  )
    return
  if (
    method === 'PUT' &&
    channelId &&
    !window.confirm('Todos os links deste token poderão ler o canal selecionado. Continuar?')
  )
    return
  busy.value = true
  try {
    const result = await $fetch<Access>('/api/sentry/overlays/access', {
      method,
      headers: { 'x-vpn-csrf': '1' },
      body: method === 'PUT' ? { channelId } : undefined
    })
    access.value = method === 'DELETE' ? { key: null, channelId: null, editorial: false } : result
    toast.add({
      title:
        method === 'DELETE'
          ? 'Token revogado'
          : method === 'POST'
            ? 'Token gerado'
            : 'Canal atualizado',
      color: 'success'
    })
  } catch {
    toast.add({ title: 'Não foi possível atualizar o acesso aos overlays.', color: 'error' })
  } finally {
    busy.value = false
  }
}
const tabs = [
  { label: 'Cenas', slot: 'scenes' as const },
  { label: 'News', slot: 'news' as const },
  { label: 'Monitor', slot: 'monitor' as const }
]
</script>

<template>
  <main class="mx-auto w-full max-w-4xl space-y-5">
    <p
      v-if="status === 'pending'"
      role="status"
    >
      Carregando fontes…
    </p>
    <UButton
      v-else-if="error"
      @click="refresh()"
    >
      Recarregar fontes
    </UButton>
    <template v-else-if="access">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-muted">
          {{
            access.key
              ? 'Cole o link em uma Fonte de Navegador no OBS.'
              : 'Crie um token para ativar as fontes desta conta.'
          }}
          Quem tiver um link pode ler os dados do canal selecionado.
        </p>
        <UButton
          v-if="!access.key"
          :loading="busy"
          @click="manage('POST')"
        >
          Criar token
        </UButton>
        <UDropdownMenu
          v-else
          :items="[
            { label: 'Substituir token', onSelect: () => manage('POST') },
            { label: 'Revogar token', color: 'error', onSelect: () => manage('DELETE') }
          ]"
        >
          <UButton
            icon="i-lucide-key-round"
            variant="outline"
            :disabled="busy"
            trailing-icon="i-lucide-chevron-down"
          >
            Token da conta
          </UButton>
        </UDropdownMenu>
      </div>
      <UTabs
        :items="tabs"
        variant="link"
        :ui="{ list: 'justify-start', trigger: 'grow-0' }"
      >
        <template #scenes>
          <p class="py-3 text-sm text-muted">
            Cenas em loop. Use a resolução da transmissão, como 1920 × 1080.
          </p>
          <div class="divide-y divide-default">
            <ObsSource
              v-for="scene in obsScenes"
              :key="scene.slug"
              :label="scene.label"
              :slug="scene.slug"
              :credential="access.key"
            >
              <ObsSceneArt
                :scene="scene"
                class="preview"
              />
            </ObsSource>
          </div>
        </template>
        <template #news><ObsNewsSources :credential="access.key" /></template>
        <template #monitor>
          <ObsMonitorSources
            :access="access"
            :busy="busy"
            @select="manage('PUT', $event)"
          />
        </template>
      </UTabs>
    </template>
  </main>
</template>
