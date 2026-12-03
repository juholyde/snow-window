<script setup lang="ts">
import type { Undoable } from '../lib/undoSlot'

/** The pending Undo and the short message toast. */
defineProps<{ undoable: Undoable | null; toast: { text: string; error?: boolean } | null }>()
const emit = defineEmits<{ undo: [] }>()
</script>

<template>
  <div v-if="undoable" class="undo-toast">
    <span>{{ undoable.text }}</span>
    <button type="button" @click="emit('undo')">Undo</button>
  </div>
  <div v-if="toast" class="toast" :class="{ error: toast.error }" aria-hidden="true">{{ toast.text }}</div>
</template>
