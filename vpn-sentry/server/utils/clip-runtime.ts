import { createDefaultPhraseService } from './default-phrases'
import { createDefaultPhraseRepository } from './default-phrase-repository'
import { getFoundationDatabase } from './private-database'
import { createClipIngestionService } from './clip-ingestion'
import { getClipRepository } from './clip-repository'
import { createTwitchClipsGateway } from './twitch-clips'
import { logClipStage } from './clip-logging'
import { ClipProcessingFailure, createClipProcessingService } from './clip-processing'
import { getClipProcessingRepository } from './clip-processing-repository'
import { createTwitchClipDownloader } from './clip-media'
import { createOpenAiTranscriber } from './openai-transcriber'
import { getOpenAiCredentialRepository } from './openai-credential-repository'
import { getSystemOpenAiApiKey, resolveOpenAiApiKey } from './openai-key-selection'
import { detectClipPhrases } from './clip-detection'
import { extractClipAudio } from './clip-audio'
import { createClipDiscoveryService } from './clip-discovery'
import { getClipDiscoveryRepository } from './clip-discovery-repository'
import { getClipTriggerPhrasesService } from './clip-trigger-phrases'
import { createClipManualRetryService } from './clip-manual-retry'
export function getClipIngestionService() {
  const gateway = createTwitchClipsGateway({
    clientId: process.env.NUXT_TWITCH_CLIENT_ID || '',
    encryptionKey: process.env.NUXT_TOKEN_ENCRYPTION_KEY || '',
    keyVersion: process.env.NUXT_TOKEN_KEY_VERSION || ''
  })
  return createClipIngestionService(
    getClipRepository(),
    (id, access) => gateway.getById(id, access),
    (access) => gateway.createLiveClip(access),
    gateway
  )
}

export function getClipDiscoveryService() {
  const config = {
    clientId: process.env.NUXT_TWITCH_CLIENT_ID || '',
    encryptionKey: process.env.NUXT_TOKEN_ENCRYPTION_KEY || '',
    keyVersion: process.env.NUXT_TOKEN_KEY_VERSION || ''
  }
  const gateway = createTwitchClipsGateway(config)
  return createClipDiscoveryService(getClipDiscoveryRepository(), gateway)
}

export function getClipTriggerPhrases() {
  return getClipTriggerPhrasesService()
}

export function getClipProcessingService() {
  const config = {
    clientId: process.env.NUXT_TWITCH_CLIENT_ID || '',
    encryptionKey: process.env.NUXT_TOKEN_ENCRYPTION_KEY || '',
    keyVersion: process.env.NUXT_TOKEN_KEY_VERSION || ''
  }
  const transcribe = createOpenAiTranscriber()
  return createClipProcessingService({
    repository: getClipProcessingRepository(),
    download: createTwitchClipDownloader({
      ...config,
      debug: process.env.NUXT_CLIP_DEBUG === 'true'
    }),
    getOpenAiKey: (ownerId) =>
      resolveOpenAiApiKey(getSystemOpenAiApiKey(), () =>
        getOpenAiCredentialRepository().getForProcessing(ownerId)
      ),
    transcribe: async ({ path, clipId, submissionId, apiKey }) => {
      const audio = await extractClipAudio(path).catch((error: unknown) => {
        logClipStage({
          event: 'clip.stage',
          stage: 'audio_extraction',
          outcome: 'failed',
          submissionId,
          clipId,
          failureCode: error instanceof ClipProcessingFailure ? error.code : 'provider_error'
        })
        throw error
      })
      return transcribe(audio, apiKey, { submissionId, clipId })
    },
    detect: detectClipPhrases,
    maxAttempts: 3
  })
}

export function getClipManualRetry() {
  return createClipManualRetryService(getClipProcessingRepository())
}

export function getDefaultPhraseService() {
  return createDefaultPhraseService(createDefaultPhraseRepository(getFoundationDatabase()))
}
