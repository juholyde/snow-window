<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RESORTS } from '../config/resorts'
import { homeHint, formatHint } from '../lib/distance'
import { addDays, type Day, eachDay, formatLong } from '../lib/dates'
import { useToday } from '../lib/today'
import type { Person } from '../lib/overlap'
import { downloadIcs, tripIcs } from '../lib/ics'
import { nudgeMessage, tripSummary } from '../lib/share'
import { shareTripCard } from '../lib/shareCard'
import { type Answer, allGoing, type ChecklistAction, coverage, isOver, type LogAction, nights, type CarAction, type StayAction, type Trip, type TripStatus, tally, tripLabel } from '../lib/trips'
import { type DayWeather, vibeLine } from '../lib/weather'
import AppIcon from './AppIcon.vue'
import CarPanel from './CarPanel.vue'
import ChecklistPanel from './ChecklistPanel.vue'
import MoreMenu, { type MoreItem } from './MoreMenu.vue'
import StayPanel from './StayPanel.vue'
import TripLogPanel from './TripLogPanel.vue'

const props = defineProps<{
  trip: Trip
  people: Person[]
  mine: Person[]
  forecast: Record<Day, DayWeather> | null
  busy: boolean
  fresh?: boolean
  /** Stay and car ids removed a moment ago and waiting on Undo: left out of the panels. */
  hidden?: ReadonlySet<string>
  crewName: string
  crewUrl: string
}>()
const emit = defineEmits<{
  respond: [personId: string, answer: Answer]
  status: [personId: string, status: TripStatus]
  show: []
  stay: [action: StayAction]
  car: [action: CarAction]
  checklist: [action: ChecklistAction]
  log: [action: LogAction]
  announce: [text: string]
}>()

const resort = computed(() => RESORTS.find((r) => r.id === props.trip.resortId))
const proposer = computed(() => props.people.find((p) => p.id === props.trip.proposerId))
/** Everyone with a home city, nearest first: how far each has to go. */
const homes = computed(() => {
  const r = resort.value
  if (!r) return []
  return props.people
    .flatMap((p) => {
      const h = homeHint(p.homeCity, r)
      return h ? [{ p, h, text: formatHint(h) }] : []
    })
    .sort((a, b) => a.h.km - b.h.km)
})
const n = computed(() => nights(props.trip))
const cover = computed(() => coverage(props.trip, props.people))
const t = computed(() => tally(props.trip, props.people))
const everyoneGoing = computed(() => allGoing(props.trip, props.people))

// One-time per trip per device: the first time this device sees the trip all Going.
const celebrate = ref(false)
watch(
  everyoneGoing,
  (yes) => {
    if (!yes) return
    const key = `snow-window:celebrated:${props.trip.id}`
    try {
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
    } catch {
      // Storage blocked: skip the party rather than repeat it on every visit.
      return
    }
    celebrate.value = true
    emit('announce', CELEBRATE_TEXT)
  },
  { immediate: true },
)
const CELEBRATE_TEXT = "Everyone's in! The whole crew said Going."
const FLAKES = Array.from({ length: 14 }, (_, i) => ({ x: (i * 37) % 100, delay: (i % 5) * 0.25, size: 4 + (i % 3) * 2 }))
const isMine = computed(() => props.mine.some((p) => p.id === props.trip.proposerId))
const closed = computed(() => props.trip.status === 'cancelled')
const today = useToday()
const over = computed(() => isOver(props.trip, today.value))
const dates = computed(() =>
  n.value === 0 ? formatLong(props.trip.start) : `${formatLong(props.trip.start)} – ${formatLong(props.trip.end)}`,
)
const snow = computed(() => {
  if (!props.forecast) return null
  let cm = 0
  let known = false
  for (let d = props.trip.start; d <= props.trip.end; d = addDays(d, 1)) {
    const w = props.forecast[d]
    if (w) {
      known = true
      cm += w.snowCm
    }
  }
  return known ? cm : null
})

const vibe = computed(() => {
  if (!props.forecast) return null
  const f = props.forecast
  return vibeLine(eachDay(props.trip.start, props.trip.end).flatMap((d) => (f[d] ? [f[d]] : [])))
})

const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
async function copySummary() {
  const text = tripSummary(props.trip, props.people, props.crewName, props.crewUrl)
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    window.prompt('Copy this summary:', text)
    return
  }
  copied.value = true
  emit('announce', 'Summary copied.')
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => (copied.value = false), 2500)
}

// Others who have not answered (my own pending answer has its own badge).
const waiting = computed(() => (closed.value ? [] : t.value.none.filter((p) => !props.mine.some((m) => m.id === p.id))))
const nudged = ref(false)
let nudgedTimer: ReturnType<typeof setTimeout> | undefined
async function copyNudge() {
  const text = nudgeMessage(props.trip, waiting.value, props.crewUrl)
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    window.prompt('Copy this nudge:', text)
    return
  }
  nudged.value = true
  clearTimeout(nudgedTimer)
  nudgedTimer = setTimeout(() => (nudged.value = false), 2500)
}

const sharing = ref(false)
async function shareCard() {
  sharing.value = true
  try {
    await shareTripCard(props.trip, props.people, tripSummary(props.trip, props.people, props.crewName, props.crewUrl), import.meta.env.BASE_URL)
  } catch {
    window.alert('Could not make the card on this device. Try Copy summary instead.')
  } finally {
    sharing.value = false
  }
}

function addToCalendar() {
  downloadIcs(props.trip, tripIcs(props.trip, props.people, props.crewName, props.crewUrl))
}

/** One primary action per card; everything else lives in More. */
type Primary = 'on' | 'nudge' | 'summary' | 'reopen' | 'show'
const primary = computed<Primary>(() => {
  if (props.trip.status === 'open' && isMine.value) return 'on'
  if (props.trip.status === 'open' && waiting.value.length) return 'nudge'
  if (props.trip.status === 'on') return 'summary'
  if (closed.value && isMine.value) return 'reopen'
  return 'show'
})
const menu = computed<MoreItem[]>(() => {
  const p = primary.value
  const on = props.trip.status === 'on'
  const items: (MoreItem | false)[] = [
    p !== 'show' && { id: 'show', label: 'Show on board', icon: 'board' },
    p !== 'nudge' && waiting.value.length > 0 && { id: 'nudge', label: nudged.value ? 'Nudge copied' : 'Copy nudge', icon: nudged.value ? 'check' : 'copy' },
    on && { id: 'card', label: sharing.value ? 'Making card…' : 'Share card', icon: 'external', disabled: sharing.value },
    on && { id: 'calendar', label: 'Add to calendar', icon: 'calendar' },
    isMine.value && p !== 'reopen' && props.trip.status !== 'open' && { id: 'reopen', label: 'Reopen' },
    isMine.value && !closed.value && { id: 'cancel', label: 'Cancel trip', danger: true },
  ]
  return items.filter((i): i is MoreItem => !!i)
})
async function onMenu(id: string) {
  if (id === 'show') emit('show')
  else if (id === 'nudge') {
    await copyNudge()
    if (nudged.value) emit('announce', 'Nudge copied.')
  } else if (id === 'card') await shareCard()
  else if (id === 'calendar') addToCalendar()
  else if (id === 'reopen') emit('status', props.trip.proposerId, 'open')
  else if (id === 'cancel') emit('status', props.trip.proposerId, 'cancelled')
}

const base = import.meta.env.BASE_URL
const unanswered = computed(() => !closed.value && props.mine.some((p) => !props.trip.responses[p.id]))

const ANSWERS: { id: Answer; label: string }[] = [
  { id: 'yes', label: 'Going' },
  { id: 'maybe', label: 'Maybe' },
  { id: 'no', label: "Can't" },
]
const GROUPS: { id: Answer | 'none'; label: string }[] = [
  { id: 'yes', label: 'Going' },
  { id: 'maybe', label: 'Maybe' },
  { id: 'no', label: "Can't" },
  { id: 'none', label: 'No answer' },
]
</script>

<template>
  <article class="trip" :class="[trip.status, { waiting: unanswered, fresh }]" :data-trip="trip.id">
    <img
      v-if="resort"
      class="trip-photo"
      :src="base + resort.photo.file"
      :alt="`${resort.name} in winter`"
      loading="lazy"
      width="960"
      height="720"
    />
    <div class="trip-body">
      <header class="trip-head">
        <div>
          <h3 tabindex="-1">{{ tripLabel(trip) }}</h3>
          <p class="trip-sub">
            {{ dates }} · {{ n === 0 ? 'day trip' : `${n} ${n === 1 ? 'night' : 'nights'}` }}<template v-if="trip.title"> · {{ resort?.name }}</template>
          </p>
          <p v-if="vibe" class="trip-vibe">{{ vibe }}</p>
        </div>
        <span v-if="trip.status === 'on'" class="badge on">It's on</span>
        <span v-else-if="closed" class="badge off">Cancelled</span>
        <span v-else-if="unanswered" class="badge ask">Your answer?</span>
      </header>

      <aside v-if="celebrate" class="celebrate">
        <span class="flakes" aria-hidden="true">
          <i v-for="(f, i) in FLAKES" :key="i" :style="{ left: `${f.x}%`, animationDelay: `${f.delay}s`, width: `${f.size}px`, height: `${f.size}px` }" />
        </span>
        <img :src="`${base}art/rufus-snowboard@512.png`" alt="" width="64" height="64" />
        <p><strong>Everyone's in!</strong> The whole crew said Going.</p>
        <button type="button" class="ghost" aria-label="Dismiss" @click="celebrate = false">Nice</button>
      </aside>

      <div v-if="!closed && mine.length" class="answer-rows">
        <div v-for="me in mine" :key="me.id" class="answer-row">
          <span class="as"><span aria-hidden="true">{{ me.emoji }}</span><span>{{ mine.length > 1 ? me.name : 'You' }}</span></span>
          <fieldset class="seg answer" :aria-label="`${me.name}'s answer`">
            <button
              v-for="a in ANSWERS"
              :key="a.id"
              type="button"
              :class="[`a-${a.id}`, { on: trip.responses[me.id] === a.id }]"
              :aria-pressed="trip.responses[me.id] === a.id"
              @click="emit('respond', me.id, a.id)"
            >
              {{ a.label }}
            </button>
          </fieldset>
        </div>
      </div>
      <p v-else-if="!closed" class="hint">Add yourself on the Board to answer.</p>

      <ul class="tally">
        <li v-for="g in GROUPS" :key="g.id" :class="`g-${g.id}`">
          <span class="tally-label">{{ g.label }} <strong>{{ t[g.id].length }}</strong></span>
          <span v-for="p in t[g.id]" :key="p.id" class="who-chip" :title="p.name"><span aria-hidden="true">{{ p.emoji }}</span><span class="visually-hidden">{{ p.name }}</span></span>
        </li>
      </ul>

      <p v-if="waiting.length" class="waiting-on">Waiting on {{ waiting.map((p) => `${p.emoji} ${p.name}`).join(', ') }}</p>

      <p class="trip-meta">
        <span>Suggested by {{ proposer?.emoji }} {{ proposer?.name ?? 'someone who left' }}</span>
        <span>
          Free for all of it: <span v-for="p in cover.free" :key="p.id" :title="p.name"><span aria-hidden="true">{{ p.emoji }}</span><span class="visually-hidden">{{ p.name }}</span></span>
          <template v-if="!cover.free.length">nobody yet</template>
        </span>
        <span v-if="snow !== null" class="snow-tag" :class="{ fresh: snow >= 5 }">
          <AppIcon name="snow" :size="14" /> {{ snow }} cm forecast
        </span>
      </p>
      <details v-if="homes.length" class="trip-homes">
        <summary>How far for each of you <small>{{ homes.length }}</small></summary>
        <ul>
          <li v-for="x in homes" :key="x.p.id" class="home"><span aria-hidden="true">{{ x.p.emoji }}</span> <span class="home-name">{{ x.p.name }}</span> <small>{{ x.text }}</small></li>
        </ul>
      </details>
      <p v-if="trip.note" class="trip-note">{{ trip.note }}</p>

      <TripLogPanel v-if="over" :trip="trip" :people="people" :me="mine[0]?.id ?? null" :busy="busy" @act="(a) => emit('log', a)" />
      <StayPanel v-if="trip.status === 'on' && n > 0" :trip="trip" :hidden="hidden" :people="people" :me="mine[0]?.id ?? null" :busy="busy" @act="(a) => emit('stay', a)" />
      <p v-else-if="trip.status === 'open' && n > 0" class="hint stay-later">Where to stay opens once {{ isMine ? 'you mark' : 'the proposer marks' }} it on.</p>
      <CarPanel v-if="trip.status === 'on'" :trip="trip" :hidden="hidden" :people="people" :me="mine[0]?.id ?? null" :busy="busy" @act="(a) => emit('car', a)" />
      <ChecklistPanel v-if="trip.status === 'on'" :trip="trip" :hidden="hidden" :people="people" :me="mine[0]?.id ?? null" :busy="busy" @act="(a) => emit('checklist', a)" />

      <footer class="trip-actions">
        <button v-if="primary === 'on'" type="button" class="primary" @click="emit('status', trip.proposerId, 'on')">Mark it on</button>
        <button v-else-if="primary === 'nudge'" type="button" class="ghost" @click="copyNudge">
          <AppIcon :name="nudged ? 'check' : 'copy'" :size="15" /> {{ nudged ? 'Nudge copied' : 'Copy nudge' }}
        </button>
        <button v-else-if="primary === 'summary'" type="button" class="ghost" @click="copySummary">
          <AppIcon :name="copied ? 'check' : 'copy'" :size="15" /> {{ copied ? 'Summary copied' : 'Copy summary' }}
        </button>
        <button v-else-if="primary === 'reopen'" type="button" class="ghost" @click="emit('status', trip.proposerId, 'open')">Reopen</button>
        <button v-else type="button" class="ghost" @click="emit('show')">Show on board</button>
        <MoreMenu v-if="menu.length" :items="menu" :label="`More actions for ${tripLabel(trip)}`" @pick="onMenu" />
      </footer>
    </div>
  </article>
</template>
