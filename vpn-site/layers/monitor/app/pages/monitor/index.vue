<script setup lang="ts">
import type { MonitoringChannel, MonitoringSession, MonitoringSessionPage } from '@vpn/contracts'

definePageMeta({ layout: 'dashboard', middleware: 'auth', colorMode: 'dark' })
const channels = ref<MonitoringChannel[]>([])
const sessions = ref<MonitoringSession[]>([])
const nextCursor = ref<string | null>(null)
const loading = ref(true)
const message = ref('')

async function load(more = false) {
  loading.value = !more
  message.value = ''
  try {
    const [loadedChannels, page] = await Promise.all([
      $fetch<MonitoringChannel[]>('/api/sentry/channels'),
      $fetch<MonitoringSessionPage>('/api/sentry/sessions', {
        query: more && nextCursor.value ? { cursor: nextCursor.value } : {}
      })
    ])
    channels.value = loadedChannels
    sessions.value = more ? [...sessions.value, ...page.items] : page.items
    nextCursor.value = page.nextCursor
  } catch {
    message.value = 'Não foi possível carregar suas sessões. Tente novamente.'
  } finally {
    loading.value = false
  }
}
onMounted(load)
</script>

<template>
  <DashboardPage title="Monitor">
    <div
      v-if="loading"
      role="status"
    >
      Carregando canais e sessões…
    </div>
    <UAlert
      v-else-if="message"
      color="error"
      :description="message"
      role="alert"
    />
    <UCard
      v-else
      class="text-default"
    >
      <p
        v-if="!sessions.length"
        class="text-muted"
      >
        Nenhuma sessão registrada ainda.
      </p>
      <ul
        v-else
        class="space-y-3"
      >
        <li
          v-for="session in sessions"
          :key="session.id"
        >
          <NuxtLink
            class="inline-block min-h-11 wrap-anywhere underline"
            :to="`/monitor/sessoes/${session.id}`"
          >
            {{ session.title || 'Transmissão Twitch' }} ·
            {{ new Date(session.startedAt).toLocaleString('pt-BR') }}
            <span v-if="!session.endedAt">· ao vivo</span>
          </NuxtLink>
        </li>
      </ul>
      <UButton
        v-if="nextCursor"
        class="mt-4"
        variant="outline"
        :loading="loading"
        @click="load(true)"
      >
        Carregar mais sessões
      </UButton>
    </UCard>
  </DashboardPage>
</template>
