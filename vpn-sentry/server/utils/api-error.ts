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
  CLIP_VOD_UNAVAILABLE: 'O VOD da transmissão atual ainda não está disponível na Twitch.',
  CLIP_VOD_RANGE_UNAVAILABLE: 'O trecho solicitado ainda não está disponível no VOD da Twitch.',
  CLIP_VOD_METADATA_MISMATCH: 'A Twitch retornou um clip fora do trecho solicitado.'
} as const

export class FoundationError extends Error {
  constructor(
    public statusCode: 400 | 401 | 403 | 404 | 409 | 410 | 429 | 503,
    public code?: keyof typeof clipVodErrors
  ) {
    super(code ? clipVodErrors[code] : messages[statusCode][1])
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
