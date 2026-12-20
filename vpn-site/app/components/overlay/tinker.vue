<template>
  <div class="flex items-center border-t py-2 px-5 border-neutral-700">
    <UBadge
      class="animate-pulse"
      :class="cor.bg"
    />
    <UMarquee class="min-w-0 flex-1 px-5 py-2.5 uppercase">
      <span class="flex gap-16">
        <span :class="cor.text">//</span>
        <span>{{ broadcastTitle }}</span>
      </span>
    </UMarquee>
    <OverlayStocks />
    <USeparator
      orientation="vertical"
      class="animate-pulse"
      size="md"
    />
    <div class="py-1 pl-4 whitespace-nowrap">
      <div>
        <span
          :class="cor.text"
          class="font-bold"
        >
          {{ sigla }}
        </span>
        <small><i>Roleplay</i></small>
      </div>
      <div class="text-sm">{{ nome }}</div>
    </div>
  </div>
</template>

<script lang="ts" setup>
const { cor, sigla, nome, broadcastTitle } = useOverlayState()
</script>
