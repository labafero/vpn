<script setup lang="ts">
useHead({
  htmlAttrs: { lang: 'pt-BR' },
  link: [
    { rel: 'icon', type: 'image/svg+xml', href: '/vpn-icon.svg' },
    { rel: 'manifest', href: '/site.webmanifest' }
  ]
})

const title = 'Últimas notícias'
const description = 'Notícias, reportagens e cobertura das cidades de roleplay.'

useVpnSeoDefaults({
  app: 'site',
  title,
  description
})
</script>

<template>
  <UApp>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
