<script setup lang="ts">
const props = defineProps<{ clip: string }>()
const db = useSupabaseClient()
const toast = useToast()
const { data: cities } = await db.from('city_config').select('slug')
const city = ref(cities?.[0]?.slug || '')
const { data: shares, refresh } = await useAsyncData('shared-' + props.clip, async () => {
  const { data } = await db.from('news_sources').select('city,expires_at').eq('clip', props.clip)
  return data || []
})
async function change(region?: string) {
  const { error } = region
    ? await db.from('news_sources').delete().eq('clip', props.clip).eq('city', region)
    : await db.from('news_sources').insert({ clip: props.clip, city: city.value })
  if (error) toast.add({ title: 'Não foi possível alterar o acesso', color: 'error' })
  await refresh()
}
</script>

<template>
  <UPageCard
    title="Contribuir com a redação"
    description="A equipe da cidade poderá consultar o link e os trechos detectados por até 30 dias. Revogar interrompe novas consultas. Não remove cópias externas nem matérias publicadas."
  >
    <div class="flex flex-wrap gap-3">
      <USelect
        v-model="city"
        aria-label="Cidade"
        :items="cities?.map((c) => c.slug)"
      />
      <UButton
        :disabled="!city"
        @click="change()"
      >
        Autorizar compartilhamento
      </UButton>
    </div>
    <UButton
      v-for="s in shares"
      :key="s.city"
      variant="soft"
      color="error"
      @click="change(s.city)"
    >
      Revogar · {{ s.city }} · até {{ s.expires_at.slice(0, 10) }}
    </UButton>
  </UPageCard>
</template>
