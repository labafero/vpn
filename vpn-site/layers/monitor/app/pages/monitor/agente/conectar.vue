<script setup lang="ts">
import type { MonitoringChannel } from '@vpn/contracts'
import { createLoopbackPairingRequest } from '~/utils/agent-pairing'

definePageMeta({ layout: 'dashboard', middleware: 'auth', colorMode: 'dark' })

const route = useRoute()
const client = useSupabaseClient()
const channels = ref<MonitoringChannel[]>([])
const selectedChannelId = ref('')
const loading = ref(true)
const connecting = ref(false)
const errorMessage = ref('')
const connected = ref(false)
const pairingSession = shallowRef<{ access_token: string; refresh_token: string } | null>(null)
const agentConfig = ref<{
  sentryApiUrl: string
  supabaseUrl: string
  supabaseKey: string
} | null>(null)
const loopbackPermission = ref<'granted' | 'prompt' | 'denied' | 'unsupported'>('unsupported')

const port = computed(() => {
  const value = Number(route.query.port)
  return Number.isInteger(value) && value >= 1024 && value <= 65535 ? value : null
})
const pairingState = route.query.state || sessionStorage.getItem('vpn-pair-state')
sessionStorage.removeItem('vpn-pair-state')
const state = computed(() =>
  typeof pairingState === 'string' && /^[\w-]{32,100}$/.test(pairingState) ? pairingState : null
)

onMounted(async () => {
  if (!port.value || !state.value) {
    errorMessage.value = 'Abra esta tela pelo botão Conectar do agente Windows.'
    loading.value = false
    return
  }
  try {
    const [availableChannels, { data }, config] = await Promise.all([
      $fetch<MonitoringChannel[]>('/api/sentry/channels'),
      client.auth.getSession(),
      $fetch<{ sentryApiUrl: string; supabaseUrl: string; supabaseKey: string }>(
        '/api/agent/config'
      )
    ])
    channels.value = availableChannels
    pairingSession.value = data.session
    agentConfig.value = config
    if (!data.session || !config.sentryApiUrl)
      throw new Error('Sessão VPN ou configuração do Sentry indisponível.')
    if (channels.value.length === 1) selectedChannelId.value = channels.value[0]!.id
  } catch {
    errorMessage.value = 'Não foi possível carregar a sessão e os canais Twitch.'
  } finally {
    loading.value = false
  }
  try {
    const permission = await navigator.permissions.query({
      name: 'loopback-network' as PermissionName
    })
    const updatePermission = () => {
      loopbackPermission.value = permission.state as 'granted' | 'prompt' | 'denied'
    }
    updatePermission()
    permission.addEventListener('change', updatePermission)
  } catch {
    loopbackPermission.value = 'unsupported'
  }
})

async function connectAgent() {
  if (!port.value || !state.value || !selectedChannelId.value) return
  const session = pairingSession.value
  const config = agentConfig.value
  if (!session || !config) {
    errorMessage.value = 'Sessão VPN ou configuração do Sentry indisponível.'
    return
  }
  if (loopbackPermission.value === 'denied') return

  connecting.value = true
  errorMessage.value = ''
  try {
    const response = await fetch(`http://127.0.0.1:${port.value}/pair`, {
      ...createLoopbackPairingRequest({
        state: state.value,
        accessToken: session.access_token,
        refreshToken: session.refresh_token,
        channelId: selectedChannelId.value,
        supabaseUrl: config.supabaseUrl,
        supabaseKey: config.supabaseKey,
        sentryApiUrl: config.sentryApiUrl
      })
    })
    if (!response.ok)
      throw new Error('O agente local recusou a conexão. Volte ao aplicativo e tente novamente.')
    connected.value = true
  } catch (error) {
    errorMessage.value =
      error instanceof TypeError
        ? 'Não foi possível alcançar o agente local. Permita o acesso à rede local nas configurações do navegador e tente novamente.'
        : error instanceof Error
          ? error.message
          : 'Não foi possível conectar o agente.'
  } finally {
    connecting.value = false
  }
}
</script>

<template>
  <DashboardPage title="Conectar à VPN">
    <div class="mx-auto w-full max-w-2xl space-y-6">
      <div>
        <p class="text-sm font-medium text-primary">Agente Windows</p>
        <p class="mt-3 text-muted">
          Autorize este computador a criar clips e registrar gatilhos no canal selecionado. O áudio
          e a transcrição ficam no computador.
        </p>
      </div>

      <UAlert
        v-if="connected"
        color="success"
        title="Agente conectado"
        description="Volte ao aplicativo Windows. A sessão de pareamento foi usada e não pode ser reutilizada."
      />
      <UAlert
        v-else-if="errorMessage"
        color="error"
        title="Não foi possível conectar"
        :description="errorMessage"
      />
      <UAlert
        v-if="!connected && loopbackPermission === 'denied'"
        color="warning"
        title="Acesso à rede local bloqueado"
        description="Permita o acesso à rede local para este site nas configurações do navegador e recarregue esta página."
      />

      <UCard v-if="!connected">
        <div
          v-if="loading"
          class="text-muted"
        >
          Carregando canais…
        </div>
        <template v-else>
          <label
            class="mb-2 block text-sm font-medium"
            for="agent-channel"
          >
            Canal Twitch
          </label>
          <select
            id="agent-channel"
            v-model="selectedChannelId"
            class="w-full rounded-md border border-default bg-default p-3"
          >
            <option
              value=""
              disabled
            >
              Selecione um canal
            </option>
            <option
              v-for="channel in channels"
              :key="channel.id"
              :value="channel.id"
            >
              {{ channel.login }}
            </option>
          </select>
          <p class="mt-3 text-sm text-muted">
            O pareamento conecta este navegador ao agente em 127.0.0.1. Se o navegador pedir
            permissão de rede local, permita para continuar.
          </p>
          <UButton
            class="mt-5"
            :loading="connecting"
            :disabled="
              !selectedChannelId ||
              !pairingSession ||
              !agentConfig ||
              loopbackPermission === 'denied'
            "
            @click="connectAgent"
          >
            Autorizar este computador
          </UButton>
        </template>
      </UCard>
    </div>
  </DashboardPage>
</template>
