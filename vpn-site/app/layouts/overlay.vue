<script setup lang="ts">
import type { components } from '@vpn/contracts'

const route = useRoute()
const broadcaster = useOverlayBroadcaster()
const ready = ref(false)
const failed = ref(false)
useHead({
  meta: [
    { name: 'robots', content: 'noindex, nofollow' },
    { name: 'referrer', content: 'no-referrer' }
  ]
})

watch(
  () => route.fullPath,
  (_, __, onCleanup) => {
    const key = route.hash.slice(1)
    const scene = Boolean(route.params.cena)
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    ready.value = false
    failed.value = false
    broadcaster.value = ''
    onCleanup(() => {
      controller.abort()
      clearTimeout(timer)
    })
    async function validate() {
      if (!/^[A-Za-z0-9_-]{43}$/.test(key)) {
        failed.value = true
        return
      }
      try {
        const source = await $fetch<components['schemas']['ObsOverlaySource']>(
          '/api/overlays/source',
          {
            headers: { 'x-vpn-overlay-key': key },
            signal: controller.signal,
            retry: 0,
            timeout: 10000
          }
        )
        if (controller.signal.aborted) return
        broadcaster.value = source.broadcasterId || ''
        ready.value = scene || Boolean(source.broadcasterId)
        failed.value = !ready.value
      } catch {
        if (controller.signal.aborted) return
        broadcaster.value = ''
        ready.value = false
        failed.value = true
      }
      timer = setTimeout(validate, 30000)
    }
    void validate()
  },
  { immediate: true }
)
</script>

<template>
  <slot v-if="ready" />
  <p
    v-else-if="failed"
    role="status"
  >
    Fonte indisponível. Confira o acesso em Overlays.
  </p>
</template>
