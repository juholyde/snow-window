<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { type Day, formatFull, todayLocal } from '../lib/dates'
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
const emit = defineEmits<{ close: []; toggle: [day: Day] }>()

const dialog = ref<HTMLDialogElement | null>(null)
watch(
  () => props.open,
  (open) => {
    if (open && !dialog.value?.open) dialog.value?.showModal()
    else if (!open) dialog.value?.close()
  },
)

const months = computed(() => monthGrid(props.days))
const marked = computed(() => new Set(props.mine))
const today = computed(() => todayLocal())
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
    <div class="mark-weekdays" aria-hidden="true">
      <span v-for="(w, i) in ['M', 'T', 'W', 'T', 'F', 'S', 'S']" :key="i">{{ w }}</span>
    </div>
    <div class="mark-scroll">
      <section v-for="m in months" :key="m.id" class="mark-month" :aria-label="m.label">
        <h3 class="mark-month-title">{{ m.label }}</h3>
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
  </dialog>
</template>
