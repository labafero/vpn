<script setup lang="ts">
const { authorized, refresh } = useEditorialAccess()
defineProps<{ credential: string | null }>()
const failed = ref(false)
const checking = ref(true)
const sources = [
  ['Jornal', 'jornal'],
  ['Monitoramento', 'idle'],
  ['Spectrum', 'spectrum'],
  ['Sem sinal', 'no-signal'],
  ['Sinal da transmissão', 'stream-signal'],
  ['Deck da transmissão', 'stream-signal-deck'],
  ['Deck com manchete aleatória', 'stream-signal-deck-random']
] as const

async function checkAccess() {
  checking.value = true
  failed.value = false
  try {
    await refresh()
  } catch {
    failed.value = true
  } finally {
    checking.value = false
  }
}
onMounted(checkAccess)
</script>

<template>
  <div class="pt-3">
    <p
      v-if="checking"
      role="status"
    >
      Verificando acesso à redação…
    </p>
    <UButton
      v-else-if="failed"
      variant="outline"
      @click="checkAccess"
    >
      Tentar verificar o acesso novamente
    </UButton>
    <div
      v-else-if="authorized"
      class="divide-y divide-default"
    >
      <ObsSource
        v-for="[label, slug] in sources"
        :key="label"
        :label="label"
        :slug="slug"
        :credential="credential"
      />
    </div>
    <p
      v-else
      class="text-muted"
    >
      Os overlays do News são exclusivos da equipe da redação.
    </p>
  </div>
</template>
