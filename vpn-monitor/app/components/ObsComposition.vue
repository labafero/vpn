<script setup lang="ts">
import { resolveVpnAppUrls } from '@vpn/ui'
import type { ObsLayout } from '~/utils/obs-layouts'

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
}>()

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
          <span class="label">VPN Monitor</span>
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
        v-if="model === 'handcam'"
        class="camera"
        aria-hidden="true"
      ></div>
      <section class="deck">
        <div class="headline">
          <div class="news-label">
            <span>VPN News</span>
            <span
              v-if="article"
              class="city"
            >
              {{ article.cidade }}
            </span>
          </div>
          <strong v-if="article">{{ article.title }}</strong>
          <span class="news-domain">{{ newsDomain }}</span>
        </div>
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
      </section>
    </div>
  </div>
</template>

<style scoped>
.composition {
  --surface: #05090c;
  --accent: #67e8f9;
  --line: rgb(103 232 249 / 25%);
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
  display: flex;
  min-width: 0;
  background: var(--surface);
  font-size: clamp(5px, 1.8cqh, 24px);
}
.signal {
  inset: 0 0 auto;
  align-items: stretch;
  height: min(135px, 12.5cqh);
  line-height: 1.15;
  border-bottom: 1px solid var(--line);
}
.signal-label,
.session,
.headline,
.telemetry {
  display: flex;
  min-width: 0;
  flex-direction: column;
  justify-content: center;
  gap: 0.3em;
  padding: 0.45em 1.2em;
}
.signal-label + .signal-label,
.session,
.telemetry {
  border-left: 1px solid var(--line);
}
.label,
.news-label,
.status,
.time,
.detection,
.news-domain {
  font-family: ui-monospace, monospace;
}
.label,
.news-label,
.status {
  font-size: 0.82em;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.label,
.news-label {
  color: var(--accent);
}
.status {
  color: var(--state);
  white-space: nowrap;
}
.status::before {
  display: inline-block;
  width: 0.55em;
  height: 0.55em;
  margin-right: 0.5em;
  border-radius: 50%;
  background: currentColor;
  vertical-align: 0.05em;
  content: '';
}
.time,
.detection,
.news-domain {
  color: #cbd5e1;
}
.signal strong,
.label,
.detection {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.deck {
  inset: auto 0 0;
  height: min(135px, 12.5cqh);
  overflow: hidden;
  border-top: 1px solid var(--line);
}
.headline {
  flex: 1.7;
}
.telemetry {
  flex: 1;
}
.news-label {
  display: flex;
  align-items: baseline;
  gap: 0.75em;
  white-space: nowrap;
}
.city {
  overflow: hidden;
  padding: 0.1em 0.45em;
  border: 1px solid var(--line);
  color: white;
  text-overflow: ellipsis;
}
.deck strong {
  display: -webkit-box;
  overflow: hidden;
  font-size: 1.15em;
  line-height: 1.15;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.headline strong {
  font-size: 1.45em;
}
.detection,
.news-domain,
.signal .time {
  font-size: 0.8em;
}
.tarja-inferior .panels {
  position: absolute;
  inset: auto 0 0;
  height: min(270px, 25cqh);
  display: grid;
  grid-template-rows: minmax(0, 2fr) minmax(0, 3fr);
  background: var(--surface);
  border-top: 1px solid var(--line);
}
.tarja-inferior .signal,
.tarja-inferior .deck {
  position: static;
  height: auto;
}
.tarja-inferior .deck {
  border-top: 0;
  font-size: clamp(6px, 2cqh, 26px);
}
.handcam .signal,
.handcam .deck {
  border: 1px solid var(--line);
}
.handcam .signal {
  inset: 4cqh auto auto 4cqh;
  width: max-content;
  max-width: 72cqw;
  height: 9cqh;
}
.handcam .deck {
  inset: auto auto 4cqh 4cqh;
  width: 53cqw;
  height: auto;
  min-height: 12.5cqh;
}
.camera {
  position: absolute;
  right: 4.27cqh;
  bottom: 16cqh;
  width: min(50cqh, 40cqw);
  aspect-ratio: 16 / 9;
  background:
    linear-gradient(var(--accent), var(--accent)) top left,
    linear-gradient(var(--accent), var(--accent)) top right,
    linear-gradient(var(--accent), var(--accent)) bottom left,
    linear-gradient(var(--accent), var(--accent)) bottom right,
    linear-gradient(var(--accent), var(--accent)) top left,
    linear-gradient(var(--accent), var(--accent)) top right,
    linear-gradient(var(--accent), var(--accent)) bottom left,
    linear-gradient(var(--accent), var(--accent)) bottom right;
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
</style>
