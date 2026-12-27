<script setup lang="ts">
import type { ObsLayout } from '~/utils/obs-layouts'
import type { OpenverseGif } from '~/utils/openverse-gifs'

defineProps<{
  model: ObsLayout
  channel?: string
  characterName?: string | null
  status?: string
  clock?: string
  clip?: string
  detection?: { text: string; time: string }
  article?: { title: string; cidade: string }
  gif?: OpenverseGif
}>()
const emit = defineEmits<{ 'gif-error': [id: string] }>()

const newsDomain = useRequestURL().host
</script>

<template>
  <div
    class="composition"
    :class="model"
  >
    <div class="panels">
      <header class="signal">
        <div class="signal-label">
          <strong v-if="characterName">{{ characterName }}</strong>
          <span
            v-if="status"
            class="label"
          >
            {{ status }}
          </span>
          <span
            v-if="clock"
            class="time"
          >
            {{ clock }}
          </span>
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
          <div class="clip-heading">
            <span class="label">Último clipe</span>
            <span
              v-if="channel"
              class="badge twitch"
            >
              @{{ channel }}
            </span>
          </div>
          <strong>{{ clip }}</strong>
          <span
            v-if="detection"
            class="detection"
          >
            {{ detection.time }} · {{ detection.text }}
          </span>
        </div>
        <footer class="editorial">
          <span class="news-domain">{{ newsDomain }}</span>
          <template v-if="article">
            <span class="badge">VPN News</span>
            <span class="badge">{{ article.cidade }}</span>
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

  position: relative;
  container-type: size;
  width: 100%;
  height: 100%;
  overflow: hidden;
  color: white;
  font-family: Inter, system-ui, sans-serif;
  pointer-events: none;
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
  border-top: 2px solid var(--line);
  border-bottom: 1px solid var(--line);
  line-height: 1.15;
}
.signal-label,
.telemetry {
  display: flex;
  min-width: 0;
  flex-direction: column;
  justify-content: center;
  gap: 0.25em;
  padding: 0.45em 1.2em;
}
.signal strong,
.telemetry strong {
  font-size: 1.2em;
  line-height: 1.15;
}
.label,
.time,
.detection,
.badge,
.news-domain {
  font-family: ui-monospace, monospace;
  font-variant-numeric: tabular-nums;
}
.label {
  font-size: 0.78em;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}
.clip-heading {
  display: flex;
  align-items: center;
  gap: 0.55em;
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
.badge {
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
.badge.twitch {
  color: var(--muted);
  font-size: 0.7em;
  text-transform: none;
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
