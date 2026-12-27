<script setup lang="ts">
import * as v from 'valibot'
import type { ClipTriggerPhrase } from '@vpn/contracts'

const props = defineProps<{ channelId: string | null; defaults?: boolean }>()
const endpoint = computed(() =>
  props.defaults
    ? '/api/sentry/admin/trigger-phrases'
    : props.channelId
      ? `/api/sentry/channels/${props.channelId}/trigger-phrases`
      : ''
)
const phrases = ref<ClipTriggerPhrase[]>([])
const loading = ref(true)
const saving = ref(false)
const errorMessage = ref('')
const notice = ref('')
const state = reactive({ text: '' })
const draftById = reactive<Record<string, string>>({})
const schema = v.object({
  text: v.pipe(
    v.string(),
    v.trim(),
    v.minLength(1, 'Escreva uma frase.'),
    v.maxLength(200, 'Use até 200 caracteres.')
  )
})
const headers = { 'X-VPN-CSRF': '1' }

async function refresh() {
  loading.value = true
  errorMessage.value = ''
  try {
    phrases.value = endpoint.value ? await $fetch<ClipTriggerPhrase[]>(endpoint.value) : []
    for (const phrase of phrases.value) draftById[phrase.id] = phrase.text
  } catch {
    errorMessage.value = 'Não foi possível carregar as frases-gatilho.'
  } finally {
    loading.value = false
  }
}

async function createPhrase() {
  if (!endpoint.value || saving.value) return
  saving.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    await $fetch(endpoint.value, {
      method: 'POST',
      headers,
      body: { text: state.text.trim() }
    })
    state.text = ''
    await refresh()
    notice.value = 'Frase salva. Clips pendentes com esta configuração podem entrar na análise.'
  } catch (error) {
    errorMessage.value =
      (error as { statusCode?: number }).statusCode === 400
        ? 'Essa frase já está cadastrada ou não pode ficar vazia.'
        : 'Não foi possível salvar a frase. Tente novamente.'
  } finally {
    saving.value = false
  }
}

async function updatePhrase(phrase: ClipTriggerPhrase) {
  if (!endpoint.value || saving.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    await $fetch(`${endpoint.value}/${phrase.id}`, {
      method: 'PATCH',
      headers,
      body: { text: draftById[phrase.id] }
    })
    await refresh()
    notice.value = 'Frase atualizada. Novas análises usarão a nova versão.'
  } catch {
    errorMessage.value = 'Não foi possível atualizar a frase. Verifique se não existe outra igual.'
  } finally {
    saving.value = false
  }
}

async function setEnabled(phrase: ClipTriggerPhrase, enabled: boolean) {
  if (!endpoint.value || saving.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    await $fetch(`${endpoint.value}/${phrase.id}`, {
      method: 'PATCH',
      headers,
      body: { enabled }
    })
    await refresh()
    notice.value = enabled ? 'Frase ativada.' : 'Frase desativada.'
  } catch {
    errorMessage.value = 'Não foi possível atualizar o estado da frase.'
  } finally {
    saving.value = false
  }
}

async function removeDefault(phrase: ClipTriggerPhrase) {
  if (
    !props.defaults ||
    saving.value ||
    !window.confirm(`Excluir “${phrase.text}” dos canais que seguem este padrão?`)
  )
    return
  saving.value = true
  notice.value = ''
  errorMessage.value = ''
  try {
    await $fetch(`${endpoint.value}/${phrase.id}`, { method: 'DELETE', headers })
    await refresh()
    notice.value = 'Frase padrão excluída.'
  } catch {
    errorMessage.value = 'Não foi possível excluir a frase.'
  } finally {
    saving.value = false
  }
}

onMounted(refresh)
watch(endpoint, refresh)
</script>

<template>
  <div class="space-y-4">
    <UAlert
      v-if="notice"
      color="success"
      :description="notice"
      role="status"
    />
    <UAlert
      v-if="errorMessage"
      color="error"
      :description="errorMessage"
      role="alert"
    />
    <p
      v-if="loading"
      role="status"
      class="text-muted"
    >
      Carregando configuração…
    </p>
    <UCard
      v-else-if="!endpoint"
      class="text-default"
    >
      <h2 class="text-lg font-semibold">Conecte um canal Twitch</h2>
      <p class="mt-2 text-muted">As frases são configuradas para o canal conectado à sua conta.</p>
      <UButton
        class="mt-4"
        to="/monitor/conexao"
        variant="outline"
      >
        Conectar Twitch
      </UButton>
    </UCard>
    <template v-else>
      <UCard class="text-default">
        <UForm
          :schema="schema"
          :state="state"
          class="flex flex-wrap items-end gap-3"
          @submit="createPhrase"
        >
          <UFormField
            name="text"
            label="Nova frase"
            required
            class="min-w-64 flex-1"
          >
            <UInput
              v-model="state.text"
              maxlength="200"
              placeholder="Ex.: isso foi combinado"
            />
          </UFormField>
          <UButton
            type="submit"
            :loading="saving"
          >
            Adicionar frase
          </UButton>
        </UForm>
        <p class="mt-3 text-sm text-muted">
          <template v-if="defaults">
            {{ phrases.filter((p) => p.enabled).length }} de {{ phrases.length }} frases ativas.
            Ativar uma frase pode liberar clips pendentes com consentimento.
          </template>
          <template v-else>
            A primeira frase libera a análise dos clips importados que aguardam configuração.
          </template>
        </p>
      </UCard>
      <p
        v-if="!phrases.length"
        class="rounded-lg border border-default p-5 text-muted"
      >
        {{
          defaults
            ? 'Nenhuma frase padrão cadastrada.'
            : 'Nenhuma frase configurada. Os clips importados continuarão listados e aguardando análise.'
        }}
      </p>
      <UCard
        v-for="phrase in phrases"
        :key="phrase.id"
        class="text-default"
      >
        <div class="flex flex-wrap items-end gap-3">
          <UFormField
            :label="`Frase · versão ${phrase.version}`"
            class="min-w-64 flex-1"
          >
            <UInput
              v-model="draftById[phrase.id]"
              maxlength="200"
              :disabled="saving"
              class="w-full"
            />
          </UFormField>
          <UButton
            variant="outline"
            :loading="saving"
            @click="updatePhrase(phrase)"
          >
            Salvar edição
          </UButton>
          <UCheckbox
            :model-value="phrase.enabled"
            :disabled="saving"
            :label="phrase.enabled ? 'Ativa' : 'Inativa'"
            @update:model-value="setEnabled(phrase, Boolean($event))"
          />
          <UButton
            v-if="defaults"
            color="error"
            variant="ghost"
            :disabled="saving"
            @click="removeDefault(phrase)"
          >
            Excluir
          </UButton>
        </div>
      </UCard>
    </template>
  </div>
</template>
