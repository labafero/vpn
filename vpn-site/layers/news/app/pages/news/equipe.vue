<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'dashboard', requiresNewsOwner: true })
const db = useSupabaseClient()
const { data: cities } = await db.from('city_config').select('slug')
const city = ref(cities?.[0]?.slug || '')
const user = ref('')
const role = ref('reporter')
const toast = useToast()
const { data: team, refresh } = await useAsyncData('team', async () => {
  const { data, error } = await db.from('news_team').select('*').order('city')
  if (error) throw error
  return data
})
async function change(remove?: { user_id: string; city: string }) {
  const { error } = remove
    ? await db.from('news_team').delete().eq('city', remove.city).eq('user_id', remove.user_id)
    : await db
        .from('news_team')
        .insert({ user_id: user.value.trim(), city: city.value, role: role.value })
  if (error)
    return toast.add({
      title: 'Confira o UUID e se já existe acesso nessa cidade.',
      color: 'error'
    })
  user.value = ''
  await refresh()
}
</script>

<template>
  <UDashboardPanel>
    <template #header>
      <UDashboardNavbar title="Equipe">
        <template #leading><UDashboardSidebarCollapse /></template>
      </UDashboardNavbar>
    </template>
    <template #body>
      <div class="mx-auto w-full max-w-4xl space-y-6">
        <UPageCard
          title="Delegar acesso"
          description="Cada conta começa como cidadão. Use o UUID da conta no Supabase Auth."
        >
          <form
            class="flex flex-wrap items-end gap-3"
            @submit.prevent="change()"
          >
            <UFormField label="Conta">
              <UInput
                v-model="user"
                required
                placeholder="UUID"
              />
            </UFormField>
            <UFormField label="Cidade">
              <USelect
                v-model="city"
                :items="cities?.map((c) => c.slug)"
              />
            </UFormField>
            <UFormField label="Função">
              <USelect
                v-model="role"
                :items="[
                  { label: 'Repórter', value: 'reporter' },
                  { label: 'Editor', value: 'editor' }
                ]"
              />
            </UFormField>
            <UButton
              type="submit"
              :disabled="!city"
            >
              Delegar
            </UButton>
          </form>
        </UPageCard>
        <UEmpty
          v-if="!team?.length"
          title="Nenhuma delegação"
        />
        <div
          v-for="row in team"
          :key="row.city + row.user_id"
          class="flex flex-wrap items-center justify-between gap-3 border-b border-default pb-4"
        >
          <div>
            <strong>{{ row.city }} · {{ row.role === 'editor' ? 'Editor' : 'Repórter' }}</strong>
            <p class="break-all text-sm text-muted">{{ row.user_id }}</p>
          </div>
          <UButton
            color="error"
            variant="soft"
            @click="change(row)"
          >
            Revogar
          </UButton>
        </div>
      </div>
    </template>
  </UDashboardPanel>
</template>
