<script setup lang="ts">
defineProps<{
  model: 'handcam' | 'cinema' | 'tarja-inferior'
  channel: string
  status: string
  tone: 'live' | 'pending' | 'offline' | 'error'
  title: string
  category: string
  elapsed: string
  activity?: { label: string; text: string; source?: string; time?: string }
}>()
</script>

<template>
  <div
    class="composition"
    :class="model"
    :data-tone="tone"
  >
    <div
      v-if="model === 'handcam'"
      class="camera"
      aria-hidden="true"
    ></div>
    <div
      v-if="model === 'cinema'"
      class="film-top"
    >
      <span class="brand">VPN Sentry</span>
      <strong class="channel">{{ channel }}</strong>
      <span class="status">{{ status }}</span>
      <span
        v-if="elapsed !== '—'"
        class="time"
      >
        {{ elapsed }}
      </span>
    </div>
    <section class="deck">
      <div
        v-if="model !== 'cinema'"
        class="identity"
      >
        <span class="brand">{{ channel }}</span>
        <span class="status">{{ status }}</span>
        <span
          v-if="elapsed !== '—'"
          class="time"
        >
          {{ elapsed }}
        </span>
      </div>
      <div class="headline">
        <span>{{ category || channel }}</span>
        <strong>{{ title }}</strong>
      </div>
      <div
        v-if="activity && model !== 'handcam'"
        class="telemetry"
      >
        <span>{{ activity.label }}</span>
        <strong>{{ activity.text }}</strong>
        <span v-if="activity.source">
          {{ activity.source }}
          <span class="time">· {{ activity.time }}</span>
        </span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.composition {
  --surface: #18181b;
  --line: #3f3f46;
  --secondary: #d4d4d8;
  --state: #d4d4d8;
  position: relative;
  container-type: size;
  width: 100%;
  height: 100%;
  overflow: hidden;
  color: #fff;
  font-family: Inter, system-ui, sans-serif;
  pointer-events: none;
}
.camera,
.deck,
.film-top {
  font-size: clamp(6px, 1.67cqh, 24px);
}
.deck,
.film-top {
  position: absolute;
  display: flex;
  align-items: stretch;
  background-color: var(--surface);
}
.deck {
  right: 0;
  bottom: 0;
  left: 0;
  height: min(270px, 25cqh);
  overflow: hidden;
  border-top: 1px solid var(--line);
}
.identity,
.headline,
.telemetry {
  display: flex;
  min-width: 0;
  flex-direction: column;
  justify-content: center;
  gap: 0.35em;
  padding: 0.7em 1.35em;
}
.identity {
  border-right: 1px solid var(--line);
}
.brand {
  font-weight: 650;
}
.channel,
.brand {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
.status {
  color: var(--state);
  font-weight: 650;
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
.time {
  font-family: ui-monospace, monospace;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.headline {
  flex: 1;
}
.headline span,
.telemetry > span {
  overflow: hidden;
  color: var(--secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.headline strong {
  overflow: hidden;
  font-size: 1.55em;
  line-height: 1.12;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.telemetry {
  width: 27%;
  border-left: 1px solid var(--line);
}
.telemetry strong {
  overflow: hidden;
  font-size: 1.15em;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.film-top {
  inset: 0 0 auto;
  align-items: center;
  gap: 1.5em;
  height: min(135px, 12.5cqh);
  padding-inline: 4.44cqh;
  border-bottom: 1px solid var(--line);
}
.film-top .channel {
  flex: 1;
  color: var(--secondary);
}
.tarja-inferior .deck {
  font-size: clamp(7px, 2.15cqh, 28px);
}
.tarja-inferior .headline strong {
  font-size: 1.85em;
}
.cinema .deck {
  height: min(135px, 12.5cqh);
}
.handcam .camera,
.handcam .deck {
  right: 4.27cqh;
  left: auto;
  width: min(50cqh, 40cqw);
}
.handcam .camera {
  position: absolute;
  bottom: 16cqh;
  aspect-ratio: 16 / 9;
  border: 1px solid #a1a1aa;
}
.handcam .deck {
  bottom: 4.27cqh;
  flex-direction: column;
  height: 11.73cqh;
  font-size: clamp(6px, 1.32cqh, 18px);
}
.handcam .identity {
  min-height: 32%;
  flex-direction: row;
  align-items: center;
  border-right: 0;
  border-bottom: 1px solid var(--line);
  padding-block: 0.3em;
}
.handcam .brand {
  flex: 1;
}
.handcam .headline {
  padding-block: 0;
}
.handcam .headline strong {
  font-size: 1.24em;
}
</style>
