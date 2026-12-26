<script setup lang="ts">
const { authorized, refresh } = useEditorialAccess()
const user = useSupabaseUser()
const origin = useRequestURL().origin
const toast = useToast()
const failed = ref(false)
const checking = ref(true)
const sources = [
  ['Jornal', ''],
  ['Monitoramento', '/idle'],
  ['Spectrum', '/spectrum'],
  ['Sem sinal', '/no-signal'],
  ['Sinal da transmissão', '/stream-signal'],
  ['Deck da transmissão', '/stream-signal-deck'],
  ['Deck com manchete aleatória', '/stream-signal-deck-random']
] as const

const links = computed(() => {
  const id = user.value?.sub
  if (!authorized.value || !id) return []
  return sources.map(([label, path]) => ({
    label,
    url: `${origin}/overlay${path}?broadcaster=${encodeURIComponent(id)}`
  }))
})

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

async function copy(url: string) {
  try {
    await navigator.clipboard.writeText(url)
    toast.add({ title: 'Link copiado', color: 'success' })
  } catch {
    toast.add({ title: 'Selecione o endereço e copie manualmente.', color: 'error' })
  }
}
</script>

<template>
  <section
    class="space-y-3"
    aria-labelledby="news-sources"
  >
    <h2
      id="news-sources"
      class="text-xl font-semibold"
    >
      News
    </h2>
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
    <template v-else-if="links.length">
      <p class="text-muted">
        Ajuste o título e a cidade em
        <NuxtLink
          class="underline"
          to="/news/transmissao"
        >
          Transmissão
        </NuxtLink>
        .
      </p>
      <div class="grid gap-4 md:grid-cols-2">
        <div
          v-for="link in links"
          :key="link.url"
          class="space-y-1"
        >
          <h3 class="font-medium">{{ link.label }}</h3>
          <div class="flex gap-2">
            <UInput
              :model-value="link.url"
              :aria-label="`Endereço de ${link.label}`"
              class="min-w-0 flex-1"
              readonly
            />
            <UButton
              icon="i-lucide-copy"
              variant="outline"
              :aria-label="`Copiar link de ${link.label}`"
              @click="copy(link.url)"
            />
            <UButton
              icon="i-lucide-square-arrow-out-up-right"
              variant="outline"
              :aria-label="`Abrir ${link.label}`"
              :to="link.url"
              target="_blank"
            />
          </div>
        </div>
      </div>
    </template>
    <p
      v-else
      class="text-muted"
    >
      Os overlays do News são exclusivos da equipe da redação.
    </p>
  </section>
</template>
