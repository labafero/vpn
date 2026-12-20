<script setup lang="ts">
const user = useSupabaseUser()
</script>

<template>
  <UHeader>
    <template #title>
      VPN
      <span class="text-primary">Jornal</span>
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
