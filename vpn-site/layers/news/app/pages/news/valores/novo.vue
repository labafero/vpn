<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: ['auth', 'editorial'] })
const router = useRouter()
const toast = useToast()
function saved(selection: { cidade: string; itemId: number }) {
  toast.add({ title: 'Valor registrado', color: 'success' })
  router.push({
    path: '/news/valores',
    query: { cidade: selection.cidade, item: selection.itemId }
  })
}
</script>

<template>
  <UDashboardPanel>
    <template #header><UDashboardNavbar title="Registrar valor" /></template>
    <template #body>
      <div class="min-w-0"><MarketValueWizard @saved="saved" /></div>
    </template>
  </UDashboardPanel>
</template>
