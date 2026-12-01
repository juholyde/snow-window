<script setup lang="ts">
import { nextTick, ref, useId } from 'vue'
import AppIcon, { type IconName } from './AppIcon.vue'

/**
 * A "More" button with a menu of actions, built like PickMenu: the list opens in the top layer
 * (popover), arrows move, Enter picks, Esc closes, and focus returns to the button.
 */
export type MoreItem = { id: string; label: string; icon?: IconName; danger?: boolean; disabled?: boolean }
defineProps<{ items: MoreItem[]; label: string }>()
const emit = defineEmits<{ pick: [id: string] }>()

const id = useId()
const button = ref<HTMLButtonElement | null>(null)
const list = ref<HTMLElement | null>(null)
const open = ref(false)

const entries = () => [...(list.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]

function place() {
  const b = button.value?.getBoundingClientRect()
  const l = list.value
  if (!b || !l) return
  const below = innerHeight - b.bottom
  const height = Math.min(l.scrollHeight, 320)
  l.style.left = `${Math.max(8, Math.min(b.left, innerWidth - l.offsetWidth - 8))}px`
  l.style.top = below >= height + 8 || below > b.top ? `${b.bottom + 4}px` : `${Math.max(8, b.top - height - 4)}px`
  l.style.minWidth = `${b.width}px`
}
async function onToggle(e: Event) {
  open.value = (e as ToggleEvent).newState === 'open'
  if (!open.value) return
  place()
  await nextTick()
  entries()[0]?.focus()
}
function pick(v: string) {
  list.value?.hidePopover?.()
  button.value?.focus()
  emit('pick', v)
}
function onKey(e: KeyboardEvent) {
  const items = entries()
  const i = items.indexOf(document.activeElement as HTMLButtonElement)
  const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
  const to = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : step ? (i + step + items.length) % items.length : -1
  if (to < 0) return
  e.preventDefault()
  items[to]?.focus()
}
</script>

<template>
  <button ref="button" type="button" class="ghost more-button" :popovertarget="id" aria-haspopup="menu" :aria-expanded="open" :aria-label="label">
    More <AppIcon name="chevron" :size="14" />
  </button>
  <div :id="id" ref="list" popover="auto" class="pick-list more-list" role="menu" :aria-label="label" @toggle="onToggle" @keydown="onKey">
    <button
      v-for="o in items"
      :key="o.id"
      type="button"
      role="menuitem"
      :class="{ danger: o.danger }"
      :disabled="o.disabled"
      :data-more="o.id"
      @click="pick(o.id)"
    >
      <AppIcon v-if="o.icon" :name="o.icon" :size="15" />
      <span>{{ o.label }}</span>
    </button>
  </div>
</template>
