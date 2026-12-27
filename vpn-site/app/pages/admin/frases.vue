<script setup lang="ts">
useHead({ title: 'Frases padrão' })
</script>

<template>
  <DashboardPage title="Frases padrão">
    <div class="mx-auto w-full max-w-4xl space-y-6">
      <p class="text-muted">
        As alterações valem para todos os canais, inclusive os novos. Frases pessoais, edições e
        escolhas de ativação de cada canal são preservadas.
      </p>
      <ClipTriggerPhrases
        defaults
        :channel-id="null"
      />
    </div>
  </DashboardPage>
</template>
