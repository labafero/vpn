<script setup lang="ts">
defineProps<{ label: string; description?: string; selected: boolean; disabled: boolean }>()
defineEmits<{ choose: [] }>()
</script>

<template>
  <button
    type="button"
    class="flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors disabled:opacity-50 enabled:cursor-pointer enabled:hover:bg-elevated"
    :class="selected ? 'border-primary bg-elevated' : 'border-default'"
    :aria-pressed="selected"
    :disabled="disabled"
    @click="$emit('choose')"
  >
    <div
      v-if="$slots.default"
      class="aspect-video w-24 shrink-0 overflow-hidden rounded bg-neutral-800 sm:w-32"
    >
      <slot />
    </div>
    <span class="min-w-0 flex-1">
      <span class="block font-medium">{{ label }}</span>
      <span
        v-if="description"
        class="mt-1 block text-sm text-muted"
      >
        {{ description }}
      </span>
    </span>
    <UIcon
      v-if="selected"
      name="i-lucide-check-circle"
      class="size-5 shrink-0 text-primary"
    />
  </button>
</template>
