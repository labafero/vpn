<script setup lang="ts">
const route = useRoute()
const city = computed(() => String(route.params.cidade || ''))
const db = useSupabaseClient()
const { data, error } = await useAsyncData(
  () => 'portal-' + city.value,
  async () => {
    let q = db.from('posts').select('*').lte('published_at', new Date().toISOString())
    if (city.value) q = q.eq('cidade', city.value)
    const [articles, cities] = await Promise.all([
      q
        .order('destaque', { ascending: false })
        .order('published_at', { ascending: false })
        .limit(30),
      db.from('city_config').select('cidade_nome,slug')
    ])
    if (articles.error) throw articles.error
    return {
      articles: articles.data.map(({ id, section, title, cover_url, cidade, published_at }) => ({
        id,
        section,
        title,
        cover_url,
        cidade,
        published_at
      })),
      cities: cities.data || []
    }
  }
)
useSeoMeta({ title: () => city.value || 'Últimas notícias' })
</script>

<template>
  <UContainer class="py-10">
    <div class="flex items-end justify-between border-b-4 border-primary pb-4">
      <h1 class="font-serif text-5xl font-black tracking-tight">
        {{ city || 'Últimas notícias' }}
      </h1>
      <UButton
        variant="link"
        to="/monitor"
        icon="i-lucide-radio"
      >
        Enviar uma pista
      </UButton>
    </div>
    <nav
      aria-label="Cidades"
      class="flex flex-wrap gap-2 py-5"
    >
      <UButton
        variant="soft"
        to="/"
      >
        Todas
      </UButton>
      <UButton
        v-for="c in data?.cities"
        :key="c.slug"
        variant="ghost"
        :to="'/cidades/' + c.slug"
      >
        {{ c.cidade_nome }}
      </UButton>
    </nav>
    <UAlert
      v-if="error"
      title="Falha ao carregar as notícias"
      color="error"
    />
    <UEmpty
      v-else-if="!data?.articles.length"
      icon="i-lucide-newspaper"
      title="Ainda não há notícias publicadas"
      description="As reportagens da redação aparecerão aqui."
    />
    <section
      v-else
      class="grid gap-8 md:grid-cols-3"
    >
      <NuxtLink
        v-for="(post, i) in data.articles"
        :key="post.id"
        :to="'/noticias/' + post.id"
        class="group border-t border-default pt-4"
        :class="{ 'md:col-span-2': i === 0 }"
      >
        <img
          v-if="post.cover_url"
          :src="post.cover_url"
          alt=""
          class="mb-4 aspect-video w-full rounded-lg object-cover"
        />
        <p class="text-sm font-bold uppercase tracking-wider text-primary">
          {{ post.section || 'Geral' }} · {{ post.cidade }} · {{ post.published_at.slice(0, 10) }}
        </p>
        <h2
          class="mt-2 font-serif font-bold group-hover:underline"
          :class="i ? 'text-2xl' : 'text-4xl'"
        >
          {{ post.title }}
        </h2>
      </NuxtLink>
    </section>
  </UContainer>
</template>
