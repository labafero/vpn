<script setup lang="ts">
import type { components } from '@vpn/contracts'

type State = components['schemas']['ObsRemoteState']
const state = shallowRef<State>()
const failed = ref(false)
const busy = ref(false)
const toast = useToast()
let polling = false
let sequence = 0
let timer: ReturnType<typeof setInterval>

async function refresh() {
  if (polling || busy.value || document.hidden) return
  polling = true
  const ticket = ++sequence
  try {
    const value = await $fetch<State>('/api/sentry/overlays/scenes', { retry: 0, timeout: 4500 })
    if (ticket === sequence) {
      state.value = value
      failed.value = false
    }
  } catch {
    if (ticket === sequence) {
      failed.value = true
      state.value = undefined
    }
  } finally {
    polling = false
  }
}
async function select(targetId: string) {
  const instanceId = state.value?.instanceId
  if (!instanceId || busy.value) return
  busy.value = true
  sequence++
  try {
    state.value = await $fetch<State>('/api/sentry/overlays/scenes', {
      method: 'PUT',
      headers: { 'x-vpn-csrf': '1' },
      body: { instanceId, targetId },
      retry: 0,
      timeout: 5000
    })
  } catch {
    toast.add({ title: 'Não foi possível solicitar a troca de cena.', color: 'error' })
  } finally {
    busy.value = false
  }
}
onMounted(() => {
  void refresh()
  timer = setInterval(refresh, 2000)
  document.addEventListener('visibilitychange', refresh)
})
onUnmounted(() => {
  sequence++
  clearInterval(timer)
  document.removeEventListener('visibilitychange', refresh)
})
</script>

<template>
  <div class="space-y-4 pt-4">
    <p
      v-if="failed"
      role="status"
    >
      Não foi possível consultar o OBS. Tentando novamente…
    </p>
    <p
      v-else-if="!state"
      role="status"
    >
      Consultando o OBS…
    </p>
    <p
      v-else-if="!state.instanceId"
      class="text-muted"
    >
      No plugin VPN, conecte sua conta e ative “Permitir troca de cenas pelo VPN” na aba Cenas.
    </p>
    <template v-else>
      <p
        role="status"
        class="text-sm text-muted"
      >
        Toque para trocar a cena do OBS ao vivo. A indicação de cena ativa vem do plugin.
      </p>
      <div class="grid gap-3 sm:grid-cols-2">
        <button
          v-for="scene in state.scenes"
          :key="scene.id"
          type="button"
          :aria-pressed="state.activeId === scene.id"
          :disabled="busy || state.activeId === scene.id || Boolean(state.targetId)"
          class="flex min-h-16 items-center justify-between gap-3 rounded-lg border p-4 text-left enabled:cursor-pointer enabled:hover:bg-elevated"
          :class="state.activeId === scene.id ? 'border-primary bg-elevated' : 'border-default'"
          @click="select(scene.id)"
        >
          <span class="wrap-anywhere font-medium">{{ scene.name }}</span>
          <UBadge
            v-if="state.activeId === scene.id"
            color="success"
            variant="subtle"
          >
            Ativa
          </UBadge>
          <UBadge
            v-else-if="state.targetId === scene.id"
            variant="subtle"
          >
            Aguardando
          </UBadge>
        </button>
      </div>
    </template>
  </div>
</template>
