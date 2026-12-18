import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { path as ffmpeg } from '@seankit/ffmpeg'
import { ClipProcessingFailure } from './clip-processing'
import { MAX_TRANSCRIPTION_BYTES } from './openai-transcriber'

const run = promisify(execFile)

export async function extractClipAudio(path: string) {
  if (!ffmpeg) throw new ClipProcessingFailure('provider_error', true)
  try {
    // Only decode the first local MP4 audio track. Never pass application secrets to FFmpeg.
    const { stdout } = await run(
      ffmpeg,
      [
        '-nostdin',
        '-v',
        'error',
        '-protocol_whitelist',
        'file',
        '-f',
        'mov',
        '-i',
        path,
        '-map',
        '0:a:0',
        '-map_metadata',
        '-1',
        '-ac',
        '1',
        '-ar',
        '16000',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '64k',
        '-f',
        'mp3',
        'pipe:1'
      ],
      {
        encoding: 'buffer',
        env: {},
        timeout: 20000,
        killSignal: 'SIGKILL',
        maxBuffer: MAX_TRANSCRIPTION_BYTES
      }
    )
    if (stdout.length) return stdout
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { killed?: boolean }
    if (failure.killed || typeof failure.code === 'string') {
      throw new ClipProcessingFailure('provider_error', true)
    }
  }
  throw new ClipProcessingFailure('invalid_media', false)
}
