<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'dashboard' })
const { data: admin } = await useVpnAdmin()
if (!admin.value)
  throw createError({ statusCode: 403, statusMessage: 'Acesso reservado à administração VPN' })
useHead({ title: 'Frases padrão' })
</script>

<template>
  <div class="mx-auto w-full max-w-4xl space-y-6">
    <header class="space-y-2">
      <h1 class="text-2xl font-bold text-highlighted">Frases padrão</h1>
      <p class="text-muted">
        As alterações valem para todos os canais, inclusive os novos. Frases pessoais, edições e
        escolhas de ativação de cada canal são preservadas.
      </p>
    </header>
    <ClipTriggerPhrases
      defaults
      :channel-id="null"
    />
  </div>
</template>
