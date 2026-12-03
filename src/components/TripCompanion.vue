<script setup lang="ts">
import { computed, ref } from 'vue'
import { RESORTS } from '../config/resorts'
import { carSummary, countdownText, powderDays, snowSummary } from '../lib/countdown'
import { addDays, type Day, formatWeekday } from '../lib/dates'
import type { Person } from '../lib/overlap'
import { type ChecklistAction, type Trip, tally } from '../lib/trips'
import type { DayWeather, Forecasts } from '../lib/weather'
import AppIcon from './AppIcon.vue'
import ChecklistPanel from './ChecklistPanel.vue'

const props = defineProps<{
  trip: Trip
  today: Day
  forecasts: Forecasts | null
  people: readonly Person[]
  me: string
  busy: boolean
  /** Car and item ids removed a moment ago and waiting on Undo. */
  hidden?: ReadonlySet<string>
}>()
const emit = defineEmits<{ open: [tripId: string]; checklist: [action: ChecklistAction] }>()

const open = ref(false)
const resort = computed(() => RESORTS.find((r) => r.id === props.trip.resortId))
const text = computed(() => countdownText(props.trip, props.today) ?? '')
const forecast = computed(() => props.forecasts?.[props.trip.resortId] ?? null)
const week = computed(() => {
  const out: { day: Day; w: DayWeather | null }[] = []
  let d = props.trip.start
  if (d < props.today) d = props.today
  for (; d <= props.trip.end; d = addDays(d, 1)) {
    out.push({ day: d, w: forecast.value?.[d] ?? null })
  }
  // Days past the forecast's reach would only show dashes.
  return out.some((x) => x.w) ? out : []
})
const snow = computed(() => snowSummary(powderDays(props.trip, forecast.value, props.today)))
const cars = computed(() => props.trip.cars.filter((c) => !props.hidden?.has(c.id)))
const car = computed(() => carSummary({ ...props.trip, cars: cars.value }, props.me, props.people))
const going = computed(() => tally(props.trip, props.people))
const undecided = computed(() => [...going.value.maybe, ...going.value.none])
const stay = computed(() => props.trip.stays.find((s) => s.id === props.trip.bookedStay) ?? null)
const driver = (id: string) => props.people.find((p) => p.id === id)?.name ?? 'Someone'
</script>

<template>
  <section class="countdown companion" aria-label="Trip companion">
    <button type="button" class="companion-head" :aria-expanded="open" aria-controls="companion-body" @click="open = !open">
      <span class="countdown-head">
        <strong>{{ text }}</strong>
        <span>{{ resort?.name ?? 'Your trip' }}</span>
      </span>
      <span class="companion-sum">
        <span v-if="snow">{{ snow }}</span>
        <span v-if="car">{{ car }}</span>
      </span>
      <span class="companion-caret" aria-hidden="true" />
    </button>
    <div v-if="open" id="companion-body" class="companion-body">
      <div>
        <h3 class="companion-label">Who's going</h3>
        <p class="c-line companion-people">
          <span v-for="p in going.yes" :key="p.id">{{ p.emoji }} {{ p.name }}</span>
          <span v-if="!going.yes.length">Nobody yet</span>
        </p>
        <p v-if="undecided.length" class="c-line companion-undecided">
          Not decided: <span v-for="p in undecided" :key="p.id">{{ p.emoji }} {{ p.name }}</span>
        </p>
      </div>
      <div>
        <h3 class="companion-label">Stay</h3>
        <p class="c-line">
          <template v-if="stay">
            <a v-if="stay.url" :href="stay.url" target="_blank" rel="noopener" class="companion-link">{{ stay.name }} <AppIcon name="external" :size="14" /></a>
            <template v-else>{{ stay.name }}</template>
          </template>
          <template v-else>No place booked yet</template>
        </p>
      </div>
      <div v-if="cars.length">
        <h3 class="companion-label">Cars</h3>
        <ul class="companion-cars">
          <li v-for="c in cars" :key="c.id">
            {{ driver(c.driverId) }} drives, {{ c.seats - c.riders.length }} of {{ c.seats }} {{ c.seats === 1 ? 'seat' : 'seats' }} free
          </li>
        </ul>
      </div>
      <ChecklistPanel compact :trip="trip" :people="people" :me="me" :busy="busy" :hidden="hidden" @act="(a) => emit('checklist', a)" />
      <div class="companion-forecast">
        <h3 class="companion-label">Forecast</h3>
        <p v-if="!week.length" class="c-line">No forecast for the trip days yet</p>
        <ol v-else class="week companion-week" :style="{ gridTemplateColumns: `repeat(${Math.min(week.length, 7)}, 1fr)` }">
          <li v-for="x in week" :key="x.day" :class="{ fresh: (x.w?.snowCm ?? 0) >= 5 }">
            <span class="wd">{{ formatWeekday(x.day).slice(0, 2) }}</span>
            <template v-if="x.w">
              <AppIcon :name="x.w.kind" :size="18" />
              <span class="v">{{ x.w.snowCm ? `${x.w.snowCm}cm` : `${x.w.tMax}°` }}</span>
            </template>
            <span v-else class="v">–</span>
          </li>
        </ol>
      </div>
      <div v-if="resort?.webcams.length" class="companion-actions">
        <a v-for="cam in resort.webcams" :key="cam.url" :href="cam.url" target="_blank" rel="noopener" class="cam">
          {{ cam.label }} <AppIcon name="external" :size="14" />
        </a>
      </div>
      <button type="button" class="primary" @click="emit('open', trip.id)">Open trip</button>
    </div>
  </section>
</template>
