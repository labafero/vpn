<script setup lang="ts">
import { obsScenes } from '~/utils/obs-scenes'

definePageMeta({ layout: 'dashboard', middleware: 'auth' })
useHead({ title: 'Overlays para OBS' })
const tabs = [
  { label: 'Cenas', slot: 'scenes' as const },
  { label: 'News', slot: 'news' as const },
  { label: 'Monitor', slot: 'monitor' as const }
]
</script>

<template>
  <main class="mx-auto w-full max-w-4xl space-y-5">
    <p class="text-sm text-muted">Copie o link e cole em uma Fonte de Navegador no OBS.</p>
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
            :path="`/monitor/cenas/${scene.slug}`"
          >
            <ObsSceneArt
              :scene="scene"
              class="preview"
            />
          </ObsSource>
        </div>
      </template>
      <template #news><ObsNewsSources /></template>
      <template #monitor><ObsMonitorSources /></template>
    </UTabs>
  </main>
</template>
