<script setup lang="ts">
import { resolveVpnAppUrls } from '@vpn/ui'
import type { ObsLayout } from '~/utils/obs-layouts'
import type { OpenverseGif } from '~/utils/openverse-gifs'

defineProps<{
  model: ObsLayout
  channel: string
  status: string
  tone: 'live' | 'pending' | 'offline' | 'error'
  title: string
  category: string
  elapsed: string
  clock?: string
  clip?: string
  detection?: { text: string; source: string; time: string }
  article?: { title: string; cidade: string }
  gif?: OpenverseGif
}>()
const emit = defineEmits<{ 'gif-error': [id: string] }>()

const newsDomain = new URL(resolveVpnAppUrls('production').news).host
</script>

<template>
  <div
    class="composition"
    :class="model"
    :data-tone="tone"
  >
    <div class="panels">
      <header class="signal">
        <div class="signal-label">
          <span class="label">VPN Sentry</span>
          <strong>{{ channel }}</strong>
          <span
            v-if="clock"
            class="time"
          >
            {{ clock }}
          </span>
        </div>
        <div class="signal-label">
          <span class="status">{{ status }}</span>
          <span
            v-if="elapsed !== '—'"
            class="time"
          >
            {{ elapsed }}
          </span>
        </div>
        <div
          v-if="title || category"
          class="session"
        >
          <span
            v-if="category"
            class="label"
          >
            {{ category }}
          </span>
          <strong v-if="title">{{ title }}</strong>
        </div>
      </header>
      <div
        v-if="model === 'handcam' || model === 'handcam-gif'"
        class="camera"
        :class="{ 'gif-camera': model === 'handcam-gif' }"
      >
        <template v-if="model === 'handcam-gif'">
          <img
            v-if="gif"
            :src="gif.url"
            :alt="gif.title || 'GIF animado'"
            @error="emit('gif-error', gif.id)"
          />
          <span
            v-else
            class="gif-empty"
          >
            GIF indisponível
          </span>
          <div
            v-if="gif"
            class="gif-credit"
          >
            <span>Openverse</span>
            <a
              :href="gif.sourceUrl"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ gif.title || 'GIF' }}
            </a>
            <span
              v-if="gif.creator"
              class="gif-creator"
            >
              por {{ gif.creator }}
            </span>
            <a
              :href="gif.licenseUrl"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ gif.license.toUpperCase() }}
            </a>
          </div>
        </template>
      </div>
      <section class="deck">
        <div
          v-if="clip"
          class="telemetry"
        >
          <span class="label">Último clipe</span>
          <strong>{{ clip }}</strong>
          <span
            v-if="detection"
            class="detection"
          >
            {{ detection.time }} · {{ detection.source }} · {{ detection.text }}
          </span>
        </div>
        <footer class="editorial">
          <span class="news-domain">{{ newsDomain }}</span>
          <template v-if="article">
            <span class="city">{{ article.cidade }}</span>
            <strong class="news-title">{{ article.title }}</strong>
          </template>
        </footer>
      </section>
    </div>
  </div>
</template>

<style scoped>
.composition {
  --surface: #18181b;
  --line: #3f3f46;
  --muted: #d4d4d8;
  --state: #d4d4d8;
  position: relative;
  container-type: size;
  width: 100%;
  height: 100%;
  overflow: hidden;
  color: white;
  font-family: Inter, system-ui, sans-serif;
  pointer-events: none;
}
.composition[data-tone='live'] {
  --state: #86efac;
}
.composition[data-tone='pending'] {
  --state: #fcd34d;
}
.composition[data-tone='error'] {
  --state: #fca5a5;
}
.signal,
.deck {
  position: absolute;
  min-width: 0;
  background: var(--surface);
  font-size: clamp(5px, 1.8cqh, 24px);
}
.signal {
  inset: 0 0 auto;
  display: flex;
  align-items: stretch;
  height: min(135px, 12.5cqh);
  border-top: 2px solid var(--state);
  border-bottom: 1px solid var(--line);
  line-height: 1.15;
}
.signal-label,
.session,
.telemetry {
  display: flex;
  min-width: 0;
  flex-direction: column;
  justify-content: center;
  gap: 0.25em;
  padding: 0.45em 1.2em;
}
.signal-label + .signal-label,
.session {
  border-left: 1px solid var(--line);
}
.session {
  flex: 1;
}
.signal strong,
.telemetry strong {
  font-size: 1.2em;
  line-height: 1.15;
}
.label,
.status,
.time,
.detection,
.city,
.news-domain {
  font-family: ui-monospace, monospace;
  font-variant-numeric: tabular-nums;
}
.label,
.status {
  font-size: 0.78em;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}
.status {
  color: var(--state);
  white-space: nowrap;
}
.status::before {
  display: inline-block;
  width: 0.46em;
  height: 0.46em;
  margin-right: 0.65em;
  background: currentColor;
  vertical-align: 0.13em;
  content: '';
}
.label,
.time,
.detection,
.news-domain {
  color: var(--muted);
}
.signal strong,
.label,
.detection,
.telemetry strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.deck {
  inset: auto 0 0;
  display: flex;
  flex-direction: column;
  justify-content: end;
  height: min(135px, 12.5cqh);
  overflow: hidden;
  border-top: 1px solid var(--line);
}
.telemetry {
  flex: 1;
}
.detection,
.signal .time {
  font-size: 0.76em;
}
.editorial {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 0.7em;
  padding: 0.42em 1.2em;
  background: #27272a;
  font-size: 0.82em;
  line-height: 1.18;
}
.telemetry + .editorial {
  border-top: 1px solid var(--line);
}
.news-domain {
  flex: none;
  white-space: nowrap;
}
.city {
  flex: 0 0 auto;
  max-width: 28%;
  overflow: hidden;
  padding: 0.14em 0.4em;
  border: 1px solid #52525b;
  font-size: 0.85em;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
}
.news-title {
  display: -webkit-box;
  min-width: 0;
  overflow: hidden;
  font-weight: 550;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.tarja-inferior .panels {
  position: absolute;
  inset: auto 0 0;
  display: grid;
  height: min(270px, 25cqh);
  grid-template-rows: minmax(0, 2fr) minmax(0, 3fr);
  background: var(--surface);
}
.tarja-inferior .signal,
.tarja-inferior .deck {
  position: static;
  height: auto;
}
.tarja-inferior .deck {
  border-top: 0;
  font-size: clamp(6px, 2.2cqh, 26px);
}
.handcam .signal,
.handcam-gif .signal {
  inset: 4cqh auto auto 4cqh;
  width: max-content;
  max-width: 72cqw;
  min-height: 9cqh;
  height: auto;
}
.handcam .deck,
.handcam-gif .deck {
  inset: auto auto 4cqh 4cqh;
  width: 53cqw;
  height: auto;
  border: 1px solid var(--line);
}
.handcam .telemetry,
.handcam-gif .telemetry {
  min-height: 8cqh;
}
.camera {
  position: absolute;
  right: 4.27cqh;
  bottom: 16cqh;
  width: min(50cqh, 40cqw);
  aspect-ratio: 16 / 9;
  background:
    linear-gradient(var(--muted), var(--muted)) top left,
    linear-gradient(var(--muted), var(--muted)) top right,
    linear-gradient(var(--muted), var(--muted)) bottom left,
    linear-gradient(var(--muted), var(--muted)) bottom right,
    linear-gradient(var(--muted), var(--muted)) top left,
    linear-gradient(var(--muted), var(--muted)) top right,
    linear-gradient(var(--muted), var(--muted)) bottom left,
    linear-gradient(var(--muted), var(--muted)) bottom right;
  background-repeat: no-repeat;
  background-size:
    1.6cqh 2px,
    1.6cqh 2px,
    1.6cqh 2px,
    1.6cqh 2px,
    2px 1.6cqh,
    2px 1.6cqh,
    2px 1.6cqh,
    2px 1.6cqh;
  box-shadow: inset 0 0 0 1px var(--line);
}
.gif-camera {
  overflow: hidden;
  background: #09090b;
  box-shadow: inset 0 0 0 2px #d4d4d8;
}
.gif-camera img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.gif-empty,
.gif-credit {
  position: absolute;
  right: 0;
  left: 0;
  display: flex;
  align-items: center;
  gap: 0.7em;
  padding: 0.45em 0.7em;
  background: rgb(9 9 11 / 82%);
  font-size: clamp(6px, 1.1cqh, 12px);
}
.gif-empty {
  top: 50%;
  justify-content: center;
  color: white;
  transform: translateY(-50%);
}
.gif-credit {
  bottom: 0;
  overflow: hidden;
  color: white;
  white-space: nowrap;
}
.gif-credit span {
  flex: none;
  color: #d4d4d8;
}
.gif-credit .gif-creator {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
}
.gif-credit a {
  min-width: 0;
  overflow: hidden;
  color: inherit;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
