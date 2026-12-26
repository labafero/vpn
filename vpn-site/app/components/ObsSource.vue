<script setup lang="ts">
const props = defineProps<{
  label: string
  description?: string
  slug: string
  query?: Record<string, string>
  credential: string | null
  disabled?: boolean
}>()

const origin = useRequestURL().origin
const url = computed(() => {
  if (props.disabled || !props.credential) return ''
  const source = new URL(`/overlays/${props.slug}`, origin)
  if (props.query) source.search = new URLSearchParams(props.query).toString()
  source.hash = props.credential
  return source.href
})
const toast = useToast()
const manual = ref(false)
watch(url, () => {
  manual.value = false
})
async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
    manual.value = false
    toast.add({ title: `Link de ${props.label} copiado`, color: 'success' })
  } catch {
    manual.value = true
  }
}
</script>

<template>
  <article class="flex flex-col gap-3 py-4">
    <div class="flex flex-wrap items-center gap-3 sm:gap-5">
      <div
        v-if="$slots.default"
        class="aspect-video w-full overflow-hidden rounded-md bg-neutral-800 sm:w-44"
      >
        <slot />
      </div>
      <div class="min-w-40 flex-1">
        <h2 class="font-medium">{{ label }}</h2>
        <p
          v-if="description"
          class="mt-1 text-sm text-muted"
        >
          {{ description }}
        </p>
      </div>
      <div class="flex items-center gap-2">
        <UButton
          :to="url || undefined"
          :disabled="!url"
          external
          target="_blank"
          rel="noreferrer"
          variant="ghost"
          color="neutral"
          icon="i-lucide-external-link"
          :aria-label="`Abrir ${label}`"
        >
          Abrir
        </UButton>
        <UButton
          :disabled="!url"
          variant="outline"
          icon="i-lucide-copy"
          :aria-label="`Copiar link de ${label}`"
          @click="copy"
        >
          Copiar link
        </UButton>
      </div>
    </div>
    <UFormField
      v-if="manual"
      label="Selecione e copie o endereço manualmente"
    >
      <UInput
        :model-value="url"
        readonly
        class="w-full"
      />
    </UFormField>
  </article>
</template>
