<script setup lang="ts">
import type { ObsScene } from '~/utils/obs-scenes'

defineProps<{ scene: ObsScene }>()

const windows = [
  [1610, 929],
  [1835, 871],
  [1880, 721],
  [2060, 818],
  [2330, 827],
  [2465, 1027],
  [2510, 842]
]
</script>

<template>
  <div
    class="scene"
    :style="{ color: scene.color }"
  >
    <div class="landscape">
      <div class="city">
        <img
          :src="`/cenas/${scene.slug}.webp`"
          alt=""
          width="2560"
          height="1080"
        />
        <div
          class="glow sun"
          :style="{ top: (scene.sun / 1080) * 100 + '%' }"
        />
        <div class="glow beacon" />
        <div class="meteor" />
        <svg
          viewBox="0 0 2560 1080"
          aria-hidden="true"
        >
          <rect
            v-for="([x, y], i) in windows"
            :key="x"
            :x="x"
            :y="y"
            width="6"
            height="4"
            fill="#fff4cf"
            class="light"
            :style="{ animationDelay: -i * 1.7 + 's' }"
          />
          <circle
            v-for="i in 32"
            :key="i"
            :cx="1300 + ((i * 421) % 1210)"
            :cy="35 + ((i * i * 83) % 300)"
            :r="(i % 3) + 1"
            fill="white"
            class="light"
            :style="{ animationDelay: -i * 0.7 + 's' }"
          />
        </svg>
      </div>
    </div>
    <div class="titles">
      <img
        :src="`/cenas/${scene.slug}.webp`"
        :alt="scene.label"
        width="2560"
        height="1080"
      />
      <svg
        viewBox="0 0 2560 1080"
        aria-hidden="true"
      >
        <rect
          x="150"
          y="365"
          width="60"
          height="6"
          fill="white"
          class="light"
        />
      </svg>
    </div>
  </div>
</template>

<style scoped>
.scene {
  position: relative;
  overflow: hidden;
  container-type: size;
  aspect-ratio: 16 / 9;
  background: #05090c;
}
/* Keep the skyline anchored to the right and scale the lettering independently. */
.landscape {
  position: absolute;
  inset: 0;
  mask-image: linear-gradient(to right, transparent 35%, black 56%);
}
.city,
.titles {
  position: absolute;
  aspect-ratio: 64 / 27;
  top: 50%;
  transform: translateY(-50%);
}
.city {
  right: 0;
  width: max(100%, 237.03704cqh);
  mask-image: linear-gradient(to right, transparent 54%, black 62%);
}
.titles {
  left: 0;
  width: min(100%, 237.03704cqh);
  mask-image:
    linear-gradient(to right, black 53%, transparent 62%),
    linear-gradient(to bottom, transparent, black 5%, black 95%, transparent);
  mask-composite: intersect;
}
@container (aspect-ratio < 2/1) {
  .titles {
    width: 90%;
  }
}
img,
svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.glow {
  position: absolute;
  aspect-ratio: 1;
  transform: translate(-50%, -50%);
  background: radial-gradient(circle, currentColor, transparent 70%);
}
.sun {
  width: 40%;
  left: 73.4375%;
  mix-blend-mode: screen;
  animation: breathe 8s ease-in-out infinite alternate;
}
.beacon {
  top: 7.963%;
  left: 90.625%;
  width: 4%;
  color: #ff3020;
  animation: blink 2s infinite;
}
.meteor {
  position: absolute;
  top: 3%;
  left: 70%;
  width: 10%;
  height: 0.23%;
  background: linear-gradient(90deg, white, currentColor, transparent);
  animation: streak 16s linear infinite;
}
.light {
  animation: twinkle 8s ease-in-out infinite;
}
@keyframes breathe {
  from {
    opacity: 0.04;
  }
  to {
    opacity: 0.34;
  }
}
@keyframes blink {
  0%,
  35%,
  100% {
    opacity: 0;
  }
  12% {
    opacity: 1;
  }
}
@keyframes streak {
  0%,
  80% {
    opacity: 0;
    transform: rotate(-26deg);
  }
  83% {
    opacity: 0.9;
  }
  90%,
  100% {
    opacity: 0;
    transform: rotate(-26deg) translateX(-240%);
  }
}
@keyframes twinkle {
  0%,
  40%,
  100% {
    opacity: 0;
  }
  65% {
    opacity: 0.9;
  }
}
@media (prefers-reduced-motion: reduce) {
  .preview * {
    animation-play-state: paused;
  }
}
</style>
