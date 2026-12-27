<script setup lang="ts">
const brand = useRuntimeConfig().public.edition
const open = ref(false)
const client = useSupabaseClient()
const route = useRoute()
const links = computed(() =>
  [
    ['Portal', '/', 'newspaper'],
    ['Monitor', '/monitor', 'radio'],
    ['Clipes', '/monitor/clips', 'film'],
    ['Twitch', '/monitor/conexao', 'tv'],
    ['Overlays', '/overlays', 'layers'],
    ['Transmissão', '/transmissao', 'antenna'],
    ['Redação', '/news', 'pen-line'],
    ['Pautas', '/news/pautas', 'inbox'],
    ['Nova matéria', '/news/novo', 'plus'],
    ['Cidades', '/news/cidades', 'map-pin'],
    ['Valores', '/news/valores', 'chart-line'],
    ['Base', '/news/base', 'database'],
    ...(route.meta.isNewsOwner ? [['Equipe', '/news/equipe', 'users']] : []),
    ...(route.meta.isVpnAdmin ? [['Frases padrão', '/admin/frases', 'message-square-text']] : [])
  ].map(([label, to, icon]) => ({
    label,
    to,
    icon: 'i-lucide-' + icon,
    exact: true,
    onSelect: () => {
      open.value = false
    }
  }))
)
async function logout() {
  const { error } = await client.auth.signOut()
  if (!error) {
    clearNuxtData()
    await navigateTo('/')
  }
}
</script>

<template>
  <UDashboardGroup>
    <UDashboardSidebar
      v-model:open="open"
      collapsible
      resizable
    >
      <template #header="{ collapsed }">
        <UButton
          to="/"
          icon="i-lucide-newspaper"
          variant="ghost"
          :label="collapsed ? undefined : brand.name"
        />
      </template>
      <template #default="{ collapsed }">
        <UNavigationMenu
          orientation="vertical"
          :collapsed="collapsed"
          :items="links"
        />
      </template>
      <template #footer="{ collapsed }">
        <UButton
          aria-label="Sair"
          variant="ghost"
          icon="i-lucide-log-out"
          :label="collapsed ? undefined : 'Sair'"
          @click="logout"
        />
      </template>
    </UDashboardSidebar>
    <slot />
  </UDashboardGroup>
</template>
