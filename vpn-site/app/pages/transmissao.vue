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
  <DashboardPage title="Transmissão">
    <main class="mx-auto w-full max-w-4xl">
      <UCard>
        <UForm
          :state="{ title, cidade }"
          class="space-y-4"
          @submit="handleSave"
        >
          <UFormField
            label="Título"
            required
          >
            <UInput
              v-model="title"
              required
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
          <UButton
            type="submit"
            :loading="saving"
            :disabled="saving"
          >
            Salvar
          </UButton>
        </UForm>
      </UCard>
    </main>
  </DashboardPage>
</template>
