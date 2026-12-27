<script setup lang="ts">
import type { components } from '@vpn/contracts'
import { obsLayouts } from '~/utils/obs-layouts'
import { obsScenes } from '~/utils/obs-scenes'

definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Overlays para OBS' })
type Display = components['schemas']['ObsDisplay']
type Access = components['schemas']['ObsOverlayAccess']
const { data: access, status, error, refresh } = useFetch<Access>('/api/sentry/overlays/access')
const busy = ref(false)
const toast = useToast()
async function manage(method: 'POST' | 'DELETE' | 'PUT', channelId?: string | null) {
  if (busy.value || !access.value) return
  if (
    method === 'POST' &&
    access.value.key &&
    !window.confirm('Substituir o token? Atualize a URL da fonte no OBS depois da troca.')
  )
    return
  if (method === 'DELETE' && !window.confirm('Revogar o token e desativar a fonte VPN?')) return
  if (
    method === 'PUT' &&
    channelId &&
    !window.confirm('O link da fonte poderá ler o canal selecionado. Continuar?')
  )
    return
  busy.value = true
  try {
    const result = await $fetch<Access>('/api/sentry/overlays/access', {
      method,
      headers: { 'x-vpn-csrf': '1' },
      body: method === 'PUT' ? { channelId } : undefined
    })
    access.value =
      method === 'DELETE'
        ? {
            key: null,
            channelId: null,
            editorial: false,
            display: { source: 'oculto', showData: false }
          }
        : result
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
  { label: 'Fonte VPN', slot: 'source' as const },
  { label: 'Cenas do OBS', slot: 'obs' as const }
]
const groups = [
  { label: 'Cenas', slot: 'scenes' as const },
  { label: 'News', slot: 'news' as const },
  { label: 'Monitor', slot: 'monitor' as const }
]
const news = [
  ['jornal', 'Jornal'],
  ['idle', 'Monitoramento'],
  ['stream-signal', 'Sinal da transmissão'],
  ['stream-signal-deck', 'Deck da transmissão'],
  ['stream-signal-deck-random', 'Deck com manchete aleatória']
] as const
const labels: Record<string, string> = {
  oculto: 'Oculta',
  comecando: 'Começando a live',
  pausa: 'Em pausa',
  encerrando: 'Encerrando',
  'fora-do-ar': 'Fora do ar',
  ...Object.fromEntries(news),
  ...Object.fromEntries(Object.entries(obsLayouts).map(([id, item]) => [id, item.label]))
}
const origin = useRequestURL().origin
const url = computed(() =>
  access.value?.key ? `${origin}/overlays/fonte#${access.value.key}` : ''
)
const manual = ref(false)
watch(url, () => {
  manual.value = false
})
async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
    manual.value = false
    toast.add({ title: 'URL da fonte copiada', color: 'success' })
  } catch {
    manual.value = true
  }
}
async function choose(source: Display['source'], showData = false) {
  if (!access.value?.key || busy.value) return
  busy.value = true
  try {
    access.value = await $fetch<Access>('/api/sentry/overlays/display', {
      method: 'PUT',
      headers: { 'x-vpn-csrf': '1' },
      body: { source, showData }
    })
  } catch {
    toast.add({ title: 'Não foi possível trocar a fonte.', color: 'error' })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <DashboardPage title="Overlays">
    <main class="mx-auto w-full max-w-4xl">
      <UTabs
        :items="tabs"
        :unmount-on-hide="true"
      >
        <template #obs><ObsRemoteScenes /></template>
        <template #source>
          <div class="space-y-4 pt-3">
            <p
              v-if="status === 'pending'"
              role="status"
            >
              Carregando fonte…
            </p>
            <UButton
              v-else-if="error"
              @click="refresh()"
            >
              Recarregar fonte
            </UButton>
            <template v-else-if="access">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div role="status">
                  <p class="text-xs text-muted">Fonte VPN</p>
                  <p class="text-lg font-semibold">{{ labels[access.display.source] }}</p>
                </div>
                <div class="flex flex-wrap gap-2">
                  <UButton
                    v-if="!access.key"
                    :loading="busy"
                    @click="manage('POST')"
                  >
                    Criar token
                  </UButton>
                  <template v-else>
                    <UButton
                      v-if="access.display.source !== 'oculto'"
                      :disabled="busy"
                      variant="outline"
                      icon="i-lucide-eye-off"
                      @click="choose('oculto')"
                    >
                      Ocultar
                    </UButton>
                    <UButton
                      icon="i-lucide-copy"
                      :disabled="busy"
                      @click="copy"
                    >
                      Copiar URL
                    </UButton>
                    <UDropdownMenu
                      :items="[
                        { label: 'Abrir fonte', to: url, external: true, target: '_blank' },
                        { label: 'Substituir token', onSelect: () => manage('POST') },
                        { label: 'Revogar token', color: 'error', onSelect: () => manage('DELETE') }
                      ]"
                    >
                      <UButton
                        variant="ghost"
                        :disabled="busy"
                        icon="i-lucide-ellipsis"
                        aria-label="Opções da fonte"
                      />
                    </UDropdownMenu>
                  </template>
                </div>
              </div>
              <UInput
                v-if="manual"
                :model-value="url"
                readonly
                aria-label="URL da fonte"
                class="w-full"
              />
              <p class="text-sm text-muted">
                Adicione a URL uma vez como Fonte de Navegador acima do jogo. Toque em uma opção
                para exibi-la. Mantenha o link em segredo, pois ele permite ler o canal selecionado.
              </p>
              <UTabs
                :items="groups"
                variant="link"
              >
                <template #scenes>
                  <div class="grid gap-3 py-3 sm:grid-cols-2">
                    <ObsSource
                      v-for="scene in obsScenes"
                      :key="scene.slug"
                      :label="scene.label"
                      :selected="access.display.source === scene.slug"
                      :disabled="busy || !access.key"
                      @choose="choose(scene.slug)"
                    >
                      <ObsSceneArt
                        :scene="scene"
                        class="preview"
                      />
                    </ObsSource>
                  </div>
                </template>
                <template #news>
                  <p
                    v-if="!access.editorial"
                    class="py-3 text-muted"
                  >
                    {{
                      access.key
                        ? 'Acesso exclusivo da equipe da redação.'
                        : 'Crie o token para consultar o acesso editorial.'
                    }}
                  </p>
                  <div
                    v-else
                    class="grid gap-3 py-3 sm:grid-cols-2"
                  >
                    <ObsSource
                      v-for="[slug, label] in news"
                      :key="slug"
                      :label="label"
                      :selected="access.display.source === slug"
                      :disabled="busy || !access.key"
                      @choose="choose(slug)"
                    />
                  </div>
                </template>
                <template #monitor>
                  <ObsMonitorSources
                    :access="access"
                    :busy="busy"
                    @select="manage('PUT', $event)"
                    @choose="choose"
                  />
                </template>
              </UTabs>
            </template>
          </div>
        </template>
      </UTabs>
    </main>
  </DashboardPage>
</template>
