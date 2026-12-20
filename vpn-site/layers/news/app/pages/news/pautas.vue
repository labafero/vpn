<script setup lang="ts">
definePageMeta({ middleware: 'auth', layout: 'dashboard' })
const db = useSupabaseClient()
const toast = useToast()
const { data: cities } = await db.from('city_config').select('slug')
const roles = await Promise.all(
  (cities || []).map(async ({ slug }) => ({
    city: slug,
    read: (await db.rpc('can_report', { region: slug })).data,
    edit: (await db.rpc('can_report', { region: slug, editing: true })).data
  }))
)
const accessible = roles.filter((r) => r.read)
if (!accessible.length)
  throw createError({ statusCode: 403, statusMessage: 'Sem acesso à redação' })
const city = ref(accessible[0]!.city)
const { data, refresh } = await useAsyncData(
  'news-work',
  async () => {
    const [drafts, clips, links] = await Promise.all([
      db.from('pitches').select('*').eq('city', city.value),
      db.rpc('available_evidence'),
      db.from('pitch_sources').select('*').eq('city', city.value)
    ])
    if (drafts.error || clips.error || links.error) throw createError({ statusCode: 403 })
    return {
      drafts: drafts.data,
      clips: clips.data.filter((c) => c.city === city.value),
      links: links.data
    }
  },
  { watch: [city] }
)
const title = ref('')
const current = ref('')
const draft = computed(() => data.value?.drafts.find((p) => p.id === current.value))
watch(city, () => {
  current.value = ''
})
const editor = computed(() => accessible.some((r) => r.city === city.value && r.edit))
async function done(result: { error: unknown }) {
  if (result.error)
    return toast.add({
      title: 'Não foi possível concluir. Confira o acesso e a versão salva.',
      color: 'error'
    })
  await refresh()
}
async function create() {
  const result = await db
    .from('pitches')
    .insert({ title: title.value, city: city.value })
    .select('id')
    .single()
  await done(result)
  if (result.data) {
    current.value = result.data.id
    title.value = ''
  }
}
async function save() {
  const p = draft.value
  if (p)
    await done(
      await db
        .from('pitches')
        .update({ title: p.title, body: p.body })
        .eq('id', p.id)
        .select()
        .single()
    )
}
function linked(clip: string) {
  return data.value?.links.some((l) => l.pitch === current.value && l.clip === clip)
}
async function toggle(clip: string) {
  const table = db.from('pitch_sources')
  await done(
    linked(clip)
      ? await table.delete().eq('pitch', current.value).eq('clip', clip)
      : await table.insert({ pitch: current.value, city: city.value, clip })
  )
}
async function publish() {
  const p = draft.value
  if (p && window.confirm('Publicar a versão salva e revisada no portal?'))
    await done(
      await db.rpc('publish_pitch', { item: p.id, reviewed_title: p.title, reviewed_body: p.body })
    )
}
</script>

<template>
  <UDashboardPanel>
    <template #header>
      <UDashboardNavbar title="Pautas">
        <template #right>
          <USelect
            v-model="city"
            aria-label="Cidade"
            :items="accessible.map((r) => r.city)"
          />
        </template>
      </UDashboardNavbar>
    </template>
    <template #body>
      <div class="grid gap-6 lg:grid-cols-3">
        <div class="space-y-4">
          <form
            class="flex gap-2"
            @submit.prevent="create"
          >
            <UInput
              v-model="title"
              required
              placeholder="Título da pauta"
            />
            <UButton type="submit">Criar</UButton>
          </form>
          <UButton
            v-for="p in data?.drafts"
            :key="p.id"
            block
            :variant="current === p.id ? 'soft' : 'ghost'"
            @click="current = p.id"
          >
            {{ p.title }}
          </UButton>
        </div>
        <div
          v-if="draft"
          class="space-y-4"
        >
          <UInput
            v-model="draft.title"
            aria-label="Título"
            class="w-full"
            :disabled="!!draft.post_id"
          />
          <UTextarea
            v-model="draft.body"
            class="w-full"
            :rows="12"
            placeholder="Apuração"
            :disabled="!!draft.post_id"
          />
          <UButton
            v-if="draft.post_id"
            :to="'/noticias/' + draft.post_id"
          >
            Ler publicação
          </UButton>
          <div
            v-else
            class="flex flex-wrap gap-3"
          >
            <UButton @click="save">Salvar rascunho</UButton>
            <UButton
              v-if="editor"
              variant="outline"
              @click="publish"
            >
              Revisar e publicar
            </UButton>
          </div>
        </div>
        <UEmpty
          v-else
          title="Crie ou abra uma pauta"
        />
        <div class="space-y-3">
          <h2 class="font-semibold">Fontes autorizadas</h2>
          <UButton
            variant="link"
            @click="refresh()"
          >
            Atualizar fontes e rascunhos
          </UButton>
          <UCard
            v-for="c in data?.clips"
            :key="c.clip"
          >
            <UButton
              :href="c.link"
              target="_blank"
              variant="link"
            >
              Abrir clipe
            </UButton>
            <p>{{ c.marks }}</p>
            <UButton
              v-if="draft && !draft.post_id"
              variant="soft"
              @click="toggle(c.clip)"
            >
              {{ linked(c.clip) ? 'Desvincular' : 'Vincular à pauta' }}
            </UButton>
          </UCard>
        </div>
      </div>
    </template>
  </UDashboardPanel>
</template>
