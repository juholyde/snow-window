<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Person } from '../lib/overlap'
import { MAX_ALBUM_URL, MAX_VERDICT_LINE } from '../lib/rules'
import { averageStars, type LogAction, type Trip } from '../lib/trips'
import AppIcon from './AppIcon.vue'

/** How was it?, once a trip that was on has ended: each member's snow stars and line, and one album link. */
const props = defineProps<{
  trip: Trip
  people: readonly Person[]
  me: string | null
  busy: boolean
}>()
const emit = defineEmits<{ act: [action: LogAction] }>()

const STARS = [1, 2, 3, 4, 5] as const
const mine = computed(() => props.trip.log.find((v) => v.userId === props.me) ?? null)
const others = computed(() =>
  props.trip.log.flatMap((v) => {
    const p = props.people.find((x) => x.id === v.userId)
    return p && v.userId !== props.me ? [{ ...v, p }] : []
  }),
)
const average = computed(() => averageStars(props.trip.log))
const myEmoji = computed(() => props.people.find((p) => p.id === props.me)?.emoji ?? '')

const stars = ref(mine.value?.stars ?? 0)
const line = ref(mine.value?.line ?? '')
// A save from my other device comes in with the next refresh; keep a line I'm still typing.
watch(mine, (v, old) => {
  stars.value = v?.stars ?? 0
  if (line.value === (old?.line ?? '')) line.value = v?.line ?? ''
})
function rate(n: number) {
  stars.value = n
  emit('act', { kind: 'rate', tripId: props.trip.id, stars: n, line: line.value })
}
const lineDirty = computed(() => line.value.trim() !== (mine.value?.line ?? ''))
function saveLine() {
  if (stars.value) emit('act', { kind: 'rate', tripId: props.trip.id, stars: stars.value, line: line.value })
}

const editingAlbum = ref(false)
const album = ref('')
function editAlbum() {
  album.value = props.trip.albumUrl ?? ''
  editingAlbum.value = true
}
function saveAlbum() {
  emit('act', { kind: 'album', tripId: props.trip.id, url: album.value.trim() || null })
  editingAlbum.value = false
}
const albumHost = computed(() => {
  try {
    return props.trip.albumUrl ? new URL(props.trip.albumUrl).host.replace(/^www\./, '') : ''
  } catch {
    return ''
  }
})
const starsLabel = (n: number) => `${n} of 5 stars`
</script>

<template>
  <section class="car-panel log-panel" :aria-labelledby="`log-${trip.id}`">
    <header class="stay-head">
      <h3 :id="`log-${trip.id}`" tabindex="-1">How was it?</h3>
      <span class="muted-note">
        <template v-if="average !== null">
          <span class="log-avg" :aria-label="`Crew average ${average} of 5 stars`"><AppIcon name="star" :size="13" class="lit" /> {{ average }}</span>
          from {{ trip.log.length }} {{ trip.log.length === 1 ? 'verdict' : 'verdicts' }}
        </template>
        <template v-else>Rate the snow, say it in a line</template>
      </span>
    </header>

    <form v-if="me" class="log-mine" @submit.prevent="saveLine">
      <div class="log-you">
        <span class="log-who"><span aria-hidden="true">{{ myEmoji }}</span> You</span>
        <fieldset class="log-stars" aria-label="Your snow rating">
          <button
            v-for="n in STARS"
            :key="n"
            type="button"
            class="log-star"
            :aria-pressed="n === stars"
            :aria-label="starsLabel(n)"
            :disabled="busy"
            @click="rate(n)"
          >
            <AppIcon name="star" :size="22" :class="{ lit: n <= stars }" />
          </button>
        </fieldset>
      </div>
      <div class="car-form">
        <input
          :id="`log-line-${trip.id}`"
          v-model="line"
          :maxlength="MAX_VERDICT_LINE"
          aria-label="Your verdict in one line"
          placeholder="Powder till noon, then slush…"
        />
        <button type="submit" class="primary small-btn" :disabled="busy || !stars || !lineDirty">Save</button>
      </div>
      <p v-if="!stars && line.trim()" class="muted-note">Pick the stars first.</p>
    </form>

    <ul v-if="others.length" class="car-list log-list">
      <li v-for="v in others" :key="v.userId" class="log-row">
        <span class="log-who"><span aria-hidden="true">{{ v.p.emoji }}</span> {{ v.p.name }}</span>
        <span class="log-given" :aria-label="starsLabel(v.stars)">
          <AppIcon v-for="n in STARS" :key="n" name="star" :size="14" :class="{ lit: n <= v.stars }" />
        </span>
        <q v-if="v.line" class="log-line">{{ v.line }}</q>
      </li>
    </ul>

    <div class="log-album">
      <template v-if="trip.albumUrl && !editingAlbum">
        <a class="album-link" :href="trip.albumUrl" target="_blank" rel="noopener noreferrer">
          <AppIcon name="external" :size="15" /> Photo album<small v-if="albumHost" class="album-host"> · {{ albumHost }}</small>
        </a>
        <button v-if="me" type="button" class="ghost small-btn" :disabled="busy" @click="editAlbum">Change</button>
      </template>
      <form v-else-if="me" class="car-form log-album-form" @submit.prevent="saveAlbum">
        <input
          :id="`log-album-${trip.id}`"
          v-model="album"
          type="url"
          inputmode="url"
          :maxlength="MAX_ALBUM_URL"
          aria-label="Link to the crew's photo album"
          placeholder="Paste the photo album link"
        />
        <button type="submit" class="primary small-btn" :disabled="busy || (!album.trim() && !trip.albumUrl)">{{ album.trim() || !trip.albumUrl ? 'Save' : 'Remove' }}</button>
        <button v-if="editingAlbum" type="button" class="ghost small-btn" @click="editingAlbum = false">Cancel</button>
      </form>
    </div>
  </section>
</template>
