<script setup lang="ts">
import { obsScenes } from '~/utils/obs-scenes'

definePageMeta({
  path: '/overlays/:cena(comecando|pausa|encerrando|fora-do-ar)',
  layout: 'overlay',
  validate: (route) => obsScenes.some((scene) => scene.slug === route.params.cena)
})
const route = useRoute()
const scene = computed(() => obsScenes.find((item) => item.slug === route.params.cena))
useHead({
  title: () => `${scene.value?.label} · VPN Monitor`,
  meta: [{ name: 'robots', content: 'noindex, nofollow' }]
})
</script>

<template>
  <main class="fixed inset-0 grid place-items-center bg-black">
    <ObsSceneArt
      v-if="scene"
      :scene="scene"
      class="size-full"
    />
  </main>
</template>
