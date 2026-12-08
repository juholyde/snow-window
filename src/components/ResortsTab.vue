<script setup lang="ts">
import { computed } from 'vue'
import type { Resort } from '../config/resorts'
import { groupByArea } from '../lib/areas'
import { type Day, addDays, formatWeekday } from '../lib/dates'
import { resortMemories } from '../lib/resortMemory'
import { useToday } from '../lib/today'
import type { Trip } from '../lib/trips'
import type { Forecasts } from '../lib/weather'
import AppIcon from './AppIcon.vue'
import ResortTravel from './ResortTravel.vue'

const props = defineProps<{ forecasts: Forecasts | null; resortId: string; resorts: Resort[]; homeCity: string | null; error: boolean; trips?: Trip[] }>()
const emit = defineEmits<{ use: [id: string]; account: [] }>()

const base = import.meta.env.BASE_URL

const today = useToday()
const memories = computed(() => resortMemories(props.trips ?? [], today.value))
const week = computed<Day[]>(() => Array.from({ length: 7 }, (_, i) => addDays(today.value, i)))

/** Resorts with the most snow in the coming week first. */
const cards = computed(() =>
  props.resorts.map((r) => {
    const days = week.value.map((d) => ({ day: d, w: props.forecasts?.[r.id]?.[d] ?? null }))
    const snow = days.reduce((sum, x) => sum + (x.w?.snowCm ?? 0), 0)
    return { r, days, snow, memory: memories.value[r.id] ?? null }
  }).sort((a, b) => b.snow - a.snow),
)

/** Grouped by area; the snow sort holds inside each group. */
const groups = computed(() => groupByArea(cards.value, (c) => c.r.area))
</script>

<template>
  <div class="resorts">
    <h2 class="visually-hidden">Resorts</h2>
    <p v-if="error" class="fc-error">Couldn't reach the weather service. Webcams still work.</p>
    <section v-for="g in groups" :key="g.id" class="resort-group" :aria-labelledby="`area-${g.id}`">
    <h3 :id="`area-${g.id}`" class="group-label">{{ g.label }}</h3>
    <ul class="resort-grid">
      <li v-for="c in g.items" :key="c.r.id" class="resort" :class="{ picked: c.r.id === resortId }">
        <figure class="resort-photo">
          <img :src="base + c.r.photo.file" :alt="`${c.r.name} in winter`" loading="lazy" width="960" height="720" />
          <figcaption>
            <a :href="c.r.photo.source" target="_blank" rel="noopener">{{ c.r.photo.author }} · {{ c.r.photo.license }}</a>
          </figcaption>
        </figure>
        <header class="resort-head">
          <div>
            <h4>{{ c.r.name }}</h4>
            <small>{{ c.r.region }} · {{ c.r.elevation }} m</small>
          </div>
          <span class="week-snow" :class="{ fresh: c.snow >= 10 }">
            <span><strong>{{ c.snow }}</strong> cm</span>
            <small>next 7 days</small>
          </span>
        </header>
        <p v-if="c.memory" class="resort-memory" :data-resort-memory="c.r.id">
          <AppIcon name="star" :size="14" />
          <span><strong>{{ c.memory.stars }}</strong> from your crew · {{ c.memory.trips }} {{ c.memory.trips === 1 ? 'trip' : 'trips' }}</span>
          <q v-if="c.memory.line" class="memory-line">{{ c.memory.line }}</q>
        </p>
        <ResortTravel :resort="c.r" :home-city="homeCity" @setup="emit('account')" />
        <ol class="week">
          <li v-for="x in c.days" :key="x.day" :class="{ fresh: (x.w?.snowCm ?? 0) >= 5 }">
            <span class="wd">{{ formatWeekday(x.day).slice(0, 2) }}</span>
            <template v-if="x.w">
              <AppIcon :name="x.w.kind" :size="18" />
              <span class="v">{{ x.w.snowCm ? `${x.w.snowCm}cm` : `${x.w.tMax}°` }}</span>
            </template>
            <span v-else class="v">–</span>
          </li>
        </ol>
        <div class="resort-actions">
          <a
            v-for="(cam, i) in c.r.webcams"
            :key="cam.url"
            :href="cam.url"
            target="_blank"
            rel="noopener"
            :class="i === 0 ? 'cam primary-link' : 'cam'"
          >{{ cam.label }} <AppIcon name="external" :size="14" /></a>
          <button
            type="button"
            class="ghost use"
            :aria-pressed="c.r.id === resortId"
            @click="emit('use', c.r.id)"
          >
            {{ c.r.id === resortId ? 'On the board' : 'Show on board' }}
          </button>
        </div>
      </li>
    </ul>
    </section>
  </div>
</template>
