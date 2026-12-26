<template>
  <div class="flex h-screen flex-col justify-end overflow-hidden">
    <div
      v-if="initialized"
      class="bg-neutral-950 text-white"
    >
      <OverlayHighlights />
      <OverlayTinker />
    </div>
  </div>
</template>

<script lang="ts" setup>
useHead({ title: 'Overlay Monitoramento' })

const { init, initialized } = useOverlayState()

onMounted(() => init())
</script>
