<template>
  <main class="relative h-screen w-screen overflow-hidden">
    <OverlayRemoteLinkOsd />
  </main>
</template>

<script lang="ts" setup>
useHead({
  title: 'Sinal da transmissão',
  htmlAttrs: { style: 'background: transparent' },
  bodyAttrs: { style: 'background: transparent' }
})
</script>
