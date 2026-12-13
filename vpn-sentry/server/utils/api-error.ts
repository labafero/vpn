import { randomUUID } from 'node:crypto'
import { setHeader, setResponseStatus, type H3Event } from 'h3'
import type { ApiError } from '@vpn/contracts'

const messages = {
  400: ['INVALID_REQUEST', 'Solicitação inválida. Inicie a conexão novamente.'],
  401: ['UNAUTHORIZED', 'Entre na sua conta VPN para continuar.'],
  403: ['FORBIDDEN', 'Você não tem permissão para acessar este conteúdo.'],
  404: ['NOT_FOUND', 'O conteúdo solicitado não está disponível.'],
  409: ['CONNECTION_CONFLICT', 'Desconecte o vínculo existente antes de conectar outro canal.'],
  410: ['GONE', 'Este convite expirou ou já foi utilizado.'],
  429: [
    'RATE_LIMITED',
    'A fila de transcrição atingiu o limite. Aguarde uma vaga e tente novamente.'
  ],
  503: ['SERVICE_UNAVAILABLE', 'Serviço temporariamente indisponível. Tente novamente.']
} as const

const clipVodErrors = {
  CLIP_CREATE_PERMISSION_REQUIRED:
    'Autorize a criação de clips na Twitch na página Clips do Monitor.',
  CLIP_VOD_PERMISSION_REQUIRED:
    'Autorize o gerenciamento de clips na Twitch na página Clips do Monitor.',
  CLIP_METADATA_TIMEOUT: 'A Twitch não confirmou a criação do clip dentro do prazo esperado.',
  CLIP_LIVE_UNAVAILABLE: 'A Twitch não está disponibilizando a live para criação de clips.',
  CLIP_LIVE_RANGE_UNAVAILABLE: 'O clip criado não contém todo o trecho detectado pelo OBS.',
  CLIP_VOD_UNAVAILABLE: 'O VOD da transmissão atual ainda não está disponível na Twitch.',
  CLIP_VOD_RANGE_UNAVAILABLE: 'O trecho solicitado ainda não está disponível no VOD da Twitch.',
  CLIP_VOD_METADATA_MISMATCH: 'A Twitch retornou um clip fora do trecho solicitado.'
} as const

export type FoundationErrorDiagnostics = {
  provider?: 'twitch'
  providerType?: 'http' | 'network' | 'invalid_response'
  providerStatus?: number
  providerRequestId?: string
  diagnosticCode?: string
}

function sanitizeDiagnostics(diagnostics?: FoundationErrorDiagnostics): FoundationErrorDiagnostics {
  if (!diagnostics) return {}
  const providerStatus = diagnostics.providerStatus

  return {
    ...(diagnostics.provider === 'twitch' ? { provider: diagnostics.provider } : {}),
    ...(diagnostics.providerType === 'http' ||
    diagnostics.providerType === 'network' ||
    diagnostics.providerType === 'invalid_response'
      ? { providerType: diagnostics.providerType }
      : {}),
    ...(typeof providerStatus === 'number' &&
    Number.isInteger(providerStatus) &&
    providerStatus >= 100 &&
    providerStatus <= 599
      ? { providerStatus }
      : {}),
    ...(typeof diagnostics.providerRequestId === 'string' &&
    /^[\w.-]{1,128}$/.test(diagnostics.providerRequestId)
      ? { providerRequestId: diagnostics.providerRequestId }
      : {}),
    ...(typeof diagnostics.diagnosticCode === 'string' &&
    /^[a-z0-9_]{1,64}$/.test(diagnostics.diagnosticCode)
      ? { diagnosticCode: diagnostics.diagnosticCode }
      : {})
  }
}

export class FoundationError extends Error {
  public readonly diagnostics: FoundationErrorDiagnostics

  constructor(
    public statusCode: 400 | 401 | 403 | 404 | 409 | 410 | 429 | 503,
    public code?: keyof typeof clipVodErrors,
    diagnostics?: FoundationErrorDiagnostics
  ) {
    super(code ? clipVodErrors[code] : messages[statusCode][1])
    this.diagnostics = sanitizeDiagnostics(diagnostics)
  }
}

export function toApiError(error: unknown, requestId: string): ApiError {
  const status = error instanceof FoundationError ? error.statusCode : 503
  const [code, message] = messages[status]
  return error instanceof FoundationError && error.code
    ? { code: error.code, message: error.message, requestId }
    : { code, message, requestId }
}

export async function privateResponse<T>(
  event: H3Event,
  operation: () => Promise<T>
): Promise<T | ApiError> {
  setHeader(event, 'Cache-Control', 'no-store')
  try {
    return await operation()
  } catch (error) {
    setResponseStatus(event, error instanceof FoundationError ? error.statusCode : 503)
    return toApiError(error, randomUUID())
  }
}
