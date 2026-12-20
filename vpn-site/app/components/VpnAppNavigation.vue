<script setup lang="ts">
const brand = useRuntimeConfig().public.edition
const user = useSupabaseUser()
</script>

<template>
  <UHeader>
    <template #title>
      {{ brand.name }}
    </template>
    <template #right>
      <UButton
        to="/monitor"
        variant="ghost"
      >
        Monitor
      </UButton>
      <UButton
        to="/news"
        variant="ghost"
      >
        Redação
      </UButton>
      <UButton
        v-if="!user"
        to="/entrar"
      >
        Entrar
      </UButton>
    </template>
  </UHeader>
</template>
