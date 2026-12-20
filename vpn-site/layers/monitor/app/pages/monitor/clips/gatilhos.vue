<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: 'auth', colorMode: 'dark' })

await navigateTo('/monitor/clips?tab=gatilhos', { redirectCode: 302, replace: true })
</script>
