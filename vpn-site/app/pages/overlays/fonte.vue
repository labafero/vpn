<script setup lang="ts">
import type { components } from '@vpn/contracts'
import { obsScenes } from '~/utils/obs-scenes'
import { isObsLayout } from '~/utils/obs-layouts'

definePageMeta({ layout: false, colorMode: 'dark' })
useHead({
  title: 'Fonte VPN',
  meta: [
    { name: 'robots', content: 'noindex, nofollow' },
    { name: 'referrer', content: 'no-referrer' }
  ]
})
const news = {
  jornal: resolveComponent('SourcesJornal'),
  idle: resolveComponent('SourcesIdle'),
  'stream-signal': resolveComponent('SourcesStreamSignal'),
  'stream-signal-deck': resolveComponent('SourcesStreamSignalDeck'),
  'stream-signal-deck-random': resolveComponent('SourcesStreamSignalDeckRandom')
}
const broadcaster = useOverlayBroadcaster()
const display = shallowRef<components['schemas']['ObsDisplay']>()
const source = computed(() => display.value?.source)
const scene = computed(() => obsScenes.find((item) => item.slug === source.value))
const article = computed(() =>
  source.value && Object.hasOwn(news, source.value) ? news[source.value as keyof typeof news] : null
)
const route = useRoute()
watch(
  () => route.hash,
  (hash, _, onCleanup) => {
    const key = hash.slice(1)
    display.value = undefined
    broadcaster.value = ''
    if (!/^[A-Za-z0-9_-]{43}$/.test(key)) return
    let timer: ReturnType<typeof setTimeout>
    const controller = new AbortController()
    onCleanup(() => {
      controller.abort()
      clearTimeout(timer)
    })
    async function update() {
      try {
        const result = await $fetch<components['schemas']['ObsOverlaySource']>(
          '/api/overlays/source',
          {
            headers: { 'x-vpn-overlay-key': key },
            retry: 0,
            signal: controller.signal,
            timeout: 6000
          }
        )
        if (controller.signal.aborted) return
        broadcaster.value = result.broadcasterId || ''
        display.value = result.display
      } catch (error) {
        if (controller.signal.aborted) return
        if ((error as { statusCode?: number }).statusCode === 401) {
          display.value = undefined
          broadcaster.value = ''
          return
        }
        // Preserve the last selection during a brief network interruption.
      }
      timer = setTimeout(update, 1500)
    }
    void update()
  },
  { immediate: true }
)
</script>

<template>
  <div class="vpn-source fixed inset-0 overflow-hidden">
    <ObsSceneArt
      v-if="scene"
      :key="scene.slug"
      :scene="scene"
      class="size-full"
    />
    <SourcesMonitor
      v-else-if="isObsLayout(source)"
      :key="source"
      :model="source"
      :data-mode="Boolean(display?.showData)"
    />
    <component
      :is="article"
      v-else-if="article && broadcaster"
      :key="source"
    />
  </div>
</template>

<style>
html:has(.vpn-source),
body:has(.vpn-source) {
  background: transparent !important;
  overflow: hidden;
}
</style>
