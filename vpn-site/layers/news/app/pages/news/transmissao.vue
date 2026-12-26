<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: ['auth', 'editorial'] })

const { config, fetch, save: broadcastSave } = useBroadcastConfig()
const { all: cidades, fetchAll: fetchCidades } = useCidadeConfig()
const toast = useToast()

const title = ref('')
const cidade = ref<string | null>(null)
const saving = ref(false)

onMounted(async () => {
  await Promise.all([fetch(), fetchCidades()])
  if (config.value) {
    title.value = config.value.title
    cidade.value = config.value.cidade ?? null
  }
})

async function handleSave() {
  saving.value = true
  try {
    await broadcastSave({ title: title.value, cidade: cidade.value })
    toast.add({ title: 'Configuração salva', color: 'success' })
  } catch {
    toast.add({ title: 'Erro ao salvar', color: 'error' })
  } finally {
    saving.value = false
  }
}

const cidadeOptions = computed(() => [
  { label: 'Sem cidade', value: null },
  ...cidades.value.map((c) => ({ label: c.cidade_nome, value: c.slug }))
])
</script>

<template>
  <UDashboardPanel>
    <template #header>
      <UDashboardNavbar title="Transmissão">
        <template #right>
          <UButton
            :loading="saving"
            :disabled="saving"
            @click="handleSave"
          >
            Salvar
          </UButton>
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <div class="space-y-6">
        <!-- Transmissão -->
        <UCard>
          <UForm
            :state="{ title, cidade }"
            class="space-y-4"
            @submit="handleSave"
          >
            <UFormField
              label="Título da Transmissão"
              required
            >
              <UInput
                v-model="title"
                placeholder="Ex: Stand-by no Beach Bar"
                class="w-full"
              />
            </UFormField>

            <UFormField label="Cidade">
              <USelect
                v-model="cidade"
                :items="cidadeOptions"
                value-key="value"
                label-key="label"
                class="w-full"
              />
            </UFormField>
          </UForm>
        </UCard>

        <UButton
          to="/monitor/overlays?grupo=news"
          icon="i-lucide-layers"
          variant="outline"
        >
          Ver overlays do News no OBS
        </UButton>
      </div>
    </template>
  </UDashboardPanel>
</template>
