<script setup lang="ts">
import { onErrorCaptured, ref } from 'vue'

/** Replaces a subtree that throws while rendering with a reload card, so one bad row doesn't blank the app. */
const broken = ref(false)
const reload = () => location.reload()
onErrorCaptured((err) => {
  console.error(err)
  broken.value = true
  return false
})
</script>

<template>
  <section v-if="broken" class="crash-card" role="alert">
    <h2>Something broke</h2>
    <p>Something broke on this screen. Reload to try again; your marked days are saved.</p>
    <button type="button" class="primary" @click="reload">Reload</button>
  </section>
  <slot v-else />
</template>
