<script setup lang="ts">
const id = Number(useRoute().params.id)
const db = useSupabaseClient()
const { data: post } = await useAsyncData('article-' + id, async () => {
  const { data } = await db
    .from('posts')
    .select('title,body,cover_url,media_url,media_type,published_at,cidade')
    .eq('id', id)
    .lte('published_at', new Date().toISOString())
    .single()
  return data
})
if (!post.value) throw createError({ statusCode: 404, statusMessage: 'Notícia indisponível' })
useSeoMeta({
  title: post.value.title,
  description: post.value.body.slice(0, 155),
  ogImage: post.value.cover_url
})
</script>

<template>
  <article
    v-if="post"
    class="mx-auto max-w-3xl px-6 py-12"
  >
    <UButton
      variant="link"
      :to="'/cidades/' + post.cidade"
    >
      {{ post.cidade }}
    </UButton>
    <h1 class="my-6 font-serif text-5xl font-bold">{{ post.title }}</h1>
    <time>{{ post.published_at.slice(0, 10) }}</time>
    <img
      v-if="post.cover_url"
      :src="post.cover_url"
      class="my-8 w-full"
      alt=""
    />
    <video
      v-if="post.media_url && post.media_type === 'video'"
      controls
      :src="post.media_url"
    />
    <audio
      v-else-if="post.media_url"
      controls
      :src="post.media_url"
    />
    <p class="mt-8 whitespace-pre-wrap text-lg leading-8">{{ post.body }}</p>
  </article>
</template>
