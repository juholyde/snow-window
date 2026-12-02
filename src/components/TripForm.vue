<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { RESORTS, type Resort } from '../config/resorts'
import { groupByArea } from '../lib/areas'
import { formatLong } from '../lib/dates'
import type { Person } from '../lib/overlap'
import type { Range } from '../lib/selection'
import { coverage, nights, overlappingTrips, overlapWarning, type Trip, type TripDraft } from '../lib/trips'
import ResortTravel from './ResortTravel.vue'

/** A suggestion: dates picked on the timeline beside it, a resort and a plan. Where to stay comes once it's on. */
const props = defineProps<{
  people: Person[]
  mine: Person[]
  range: Range | null
  /** The crew's trips, to warn when the dates collide with one. */
  trips: Trip[]
  resortId: string
  /** The crew's resorts: the chips. The chosen one always shows, even outside them. */
  resorts: Resort[]
  homeCity: string | null
  busy: boolean
}>()
const emit = defineEmits<{
  create: [personId: string, draft: TripDraft]
  range: [range: Range | null]
  resort: [id: string]
  account: []
}>()

const as = ref(props.mine[0]?.id ?? '')
watch(
  () => props.mine,
  (m) => {
    if (!m.some((p) => p.id === as.value)) as.value = m[0]?.id ?? ''
  },
)
const d = reactive({ title: '', note: '' })

const base = import.meta.env.BASE_URL
const resort = computed(() => RESORTS.find((r) => r.id === props.resortId) ?? null)
const chips = computed(() => (resort.value && !props.resorts.some((r) => r.id === resort.value?.id) ? [resort.value, ...props.resorts] : props.resorts))
const chipGroups = computed(() => groupByArea(chips.value, (r) => r.area))
const n = computed(() => (props.range ? nights(props.range) : 0))
const cover = computed(() => (props.range ? coverage(props.range, props.people) : null))
const overlap = computed(() => (props.range ? overlapWarning(overlappingTrips(props.trips, props.range)) : ''))
const when = computed(() => {
  const r = props.range
  if (!r) return null
  return r.start === r.end ? formatLong(r.start) : `${formatLong(r.start)} – ${formatLong(r.end)}`
})

function submit() {
  const r = props.range
  if (!r || !as.value) return
  emit('create', as.value, { ...d, resortId: props.resortId, start: r.start, end: r.end })
}
</script>

<template>
  <form class="composer" @submit.prevent="submit">
    <header class="pick-summary" :class="{ empty: !range }">
      <div v-if="range" class="pick-row">
        <span class="trip-len" :class="{ day: n === 0 }">
          <strong>{{ n === 0 ? 1 : n }}</strong>{{ n === 0 ? 'day' : n === 1 ? 'night' : 'nights' }}
        </span>
        <div>
          <h2>{{ n === 0 ? 'Day trip' : 'Stay over' }}</h2>
          <p>{{ when }}</p>
        </div>
        <button type="button" class="ghost small-btn" @click="emit('range', null)">Clear</button>
      </div>
      <div v-else>
        <h2>Pick the dates</h2>
        <p>Tap the first day on the timeline, then the last. One tap is a day trip.</p>
      </div>
      <section v-if="resort" class="pick-place" :aria-label="`${resort.name}: how far`">
        <div class="place-head">
          <img :src="base + resort.photo.file" alt="" width="64" height="48" loading="lazy" />
          <div>
            <strong>{{ resort.name }}</strong>
            <small>{{ resort.region }} · {{ resort.elevation }} m</small>
          </div>
        </div>
        <ResortTravel :resort="resort" :home-city="homeCity" @setup="emit('account')" />
      </section>
    </header>

    <p v-if="overlap" class="overlap-warn">{{ overlap }}</p>
    <p v-if="cover" class="cover">
      <strong>{{ cover.free.length }} free</strong> for all of it<template v-if="cover.free.length">:
        <span v-for="p in cover.free" :key="p.id" :title="p.name">{{ p.emoji }}</span></template>
      <template v-if="cover.miss.length">
        · <span class="miss">misses some: <span v-for="p in cover.miss" :key="p.id" :title="p.name">{{ p.emoji }}</span></span>
      </template>
    </p>

    <fieldset class="field resort-chips">
      <legend>Resort <small>the timeline shows its forecast</small></legend>
      <div v-for="g in chipGroups" :key="g.id" class="chip-group">
        <p class="group-label">{{ g.label }}</p>
        <div class="chips">
          <label v-for="r in g.items" :key="r.id" class="chip" :class="{ on: r.id === resortId }">
            <input type="radio" name="resort" :value="r.id" :checked="r.id === resortId" @change="emit('resort', r.id)" />
            {{ r.name }}
          </label>
        </div>
      </div>
    </fieldset>
    <label class="field">
      <span>Title <small>optional</small></span>
      <input v-model="d.title" type="text" maxlength="60" placeholder="Easter powder run" />
    </label>
    <label class="field">
      <span>Plan and wishes <small>optional</small></span>
      <textarea v-model="d.note" maxlength="500" rows="2" placeholder="Drive up Friday night. A flat with a sauna, near the lifts" />
    </label>
    <p v-if="n > 0" class="muted-note later-note">Where to stay comes once the crew agrees: you'll get a prompt to ask Claude for places.</p>

    <button type="submit" class="primary" :disabled="busy || !range || !as">Suggest to the crew</button>
  </form>
</template>
