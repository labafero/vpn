<script setup lang="ts">
defineProps<{ title: string }>()
</script>

<template>
  <UDashboardPanel>
    <template #header>
      <UDashboardNavbar
        :title="title"
        :ui="{
          root: 'h-auto min-h-(--ui-header-height) flex-wrap gap-y-2 py-2',
          left: 'max-w-full',
          right: 'max-w-full flex-wrap'
        }"
      >
        <template #leading>
          <UDashboardSidebarCollapse />
          <slot name="leading" />
        </template>
        <template #title>
          <h1
            class="truncate"
            :title="title"
          >
            {{ title }}
          </h1>
        </template>
        <template
          v-if="$slots.right"
          #right
        >
          <slot name="right" />
        </template>
      </UDashboardNavbar>
    </template>
    <template #body>
      <slot />
    </template>
  </UDashboardPanel>
</template>
