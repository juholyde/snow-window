<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { type Day, formatFull } from '../lib/dates'
import { useToday } from '../lib/today'
import { allMarked, clearOpen, toggleGroup } from '../lib/markShortcuts'
import { monthGrid } from '../lib/monthGrid'
import { markDay } from '../lib/overlap'

/** Full-screen calendar (a dialog on wide screens) for marking your free days one tap at a time. */
const props = defineProps<{
  open: boolean
  days: Day[]
  /** The days I have marked. */
  mine: Day[]
  /** People free per day, me included. */
  counts: Map<Day, number>
}>()
const emit = defineEmits<{
  close: []
  toggle: [day: Day]
  /** A shortcut's result: my whole new list, and the Undo text when it cleared everything. */
  set: [next: Day[], undoText?: string]
}>()

const dialog = ref<HTMLDialogElement | null>(null)
watch(
  () => props.open,
  (open) => {
    if (open && !dialog.value?.open) dialog.value?.showModal()
    else if (!open) dialog.value?.close()
  },
)

const months = computed(() => monthGrid(props.days).map((m) => ({ ...m, days: m.cells.filter((c): c is Day => c !== null) })))
const marked = computed(() => new Set(props.mine))
const today = useToday()
const weekends = computed(() => props.days.filter((d) => markDay(d).weekend))
const holidays = computed(() => props.days.filter((d) => markDay(d).holiday))
const hasOpen = (group: readonly Day[]) => group.some((d) => d >= today.value)
const pressed = (group: readonly Day[]) => allMarked(props.mine, group, today.value)
const openMine = computed(() => props.mine.filter((d) => d >= today.value).length)

/** Said to screen readers after a shortcut, since the grid changes out of sight. */
const status = ref('')
const nDays = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`
function shortcut(group: readonly Day[]) {
  const next = toggleGroup(props.mine, group, today.value)
  const diff = next.length - props.mine.length
  status.value = diff >= 0 ? `Marked ${nDays(diff)}.` : `Cleared ${nDays(-diff)}.`
  emit('set', next)
}
function clearAll() {
  const text = `Cleared ${nDays(openMine.value)}.`
  status.value = text
  emit('set', clearOpen(props.mine, today.value), text)
}

const others = (d: Day) => (props.counts.get(d) ?? 0) - (marked.value.has(d) ? 1 : 0)

function label(d: Day): string {
  const m = markDay(d)
  const n = others(d)
  return [formatFull(d), m.holiday, m.keyDate, marked.value.has(d) ? 'free' : 'not marked', n > 0 && `${n} ${n === 1 ? 'other' : 'others'} free`]
    .filter(Boolean)
    .join(', ')
}
</script>

<template>
  <dialog ref="dialog" class="mark-sheet" aria-labelledby="mark-title" @close="emit('close')">
    <div class="mark-head">
      <h2 id="mark-title" class="mark-title">Mark your free days</h2>
      <button type="button" class="primary" @click="emit('close')">Done</button>
    </div>
    <div class="mark-shortcuts">
      <button type="button" class="mark-chip" :aria-pressed="pressed(weekends)" :disabled="!hasOpen(weekends)" @click="shortcut(weekends)">All weekends</button>
      <button type="button" class="mark-chip" :aria-pressed="pressed(holidays)" :disabled="!hasOpen(holidays)" @click="shortcut(holidays)">Holidays</button>
      <button type="button" class="mark-chip mark-clear" :disabled="!openMine" @click="clearAll">Clear all</button>
    </div>
    <div class="mark-weekdays" aria-hidden="true">
      <span v-for="(w, i) in ['M', 'T', 'W', 'T', 'F', 'S', 'S']" :key="i">{{ w }}</span>
    </div>
    <div class="mark-scroll">
      <section v-for="m in months" :key="m.id" class="mark-month" :aria-label="m.label">
        <div class="mark-month-head">
          <h3 class="mark-month-title">{{ m.label }}</h3>
          <button
            type="button"
            class="mark-chip"
            :aria-pressed="pressed(m.days)"
            :aria-label="`All of ${m.label}`"
            :disabled="!hasOpen(m.days)"
            @click="shortcut(m.days)"
          >All</button>
        </div>
        <div class="mark-grid">
          <template v-for="(d, i) in m.cells" :key="d ?? `${m.id}-blank-${i}`">
            <span v-if="!d" />
            <button
              v-else
              type="button"
              class="mark-day"
              :class="{ weekend: markDay(d).weekend, holiday: Boolean(markDay(d).holiday), on: marked.has(d), today: d === today }"
              :aria-pressed="marked.has(d)"
              :aria-label="label(d)"
              :disabled="d < today"
              :data-day="d"
              @click="emit('toggle', d)"
            >
              <span class="mark-num">{{ Number(d.slice(8)) }}</span>
              <small v-if="others(d) > 0" class="mark-count" aria-hidden="true">{{ others(d) }}</small>
            </button>
          </template>
        </div>
      </section>
    </div>
    <div v-if="open" class="visually-hidden" role="status">{{ status }}</div>
    <!-- Toasts: the modal sits above the page's own, so the app renders them here while the sheet is open. -->
    <slot />
  </dialog>
</template>
