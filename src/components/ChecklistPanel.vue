<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Person } from '../lib/overlap'
import { MAX_CHECKLIST_ITEMS, MAX_ITEM_TEXT } from '../lib/rules'
import { type ChecklistAction, checklistCount, STARTER_CHECKLIST, type Trip } from '../lib/trips'
import AppIcon from './AppIcon.vue'

/** What to pack, once a trip is on: any member adds items and ticks what they have. */
const props = defineProps<{
  trip: Trip
  people: readonly Person[]
  me: string | null
  busy: boolean
  hidden?: ReadonlySet<string>
  compact?: boolean
}>()
const emit = defineEmits<{ act: [action: ChecklistAction] }>()

/** Items left after the ones just removed (still waiting on Undo). */
const items = computed(() => props.trip.checklist.filter((i) => !props.hidden?.has(i.id)))
const text = ref('')
function add() {
  const t = text.value.trim()
  if (!t) return
  emit('act', { kind: 'add', tripId: props.trip.id, items: [t] })
  text.value = ''
}
const countText = (i: Trip['checklist'][number]) => {
  const c = checklistCount(props.trip, i, props.people)
  return c.going ? `${c.have} of ${c.going} going` : 'Nobody going yet'
}
</script>

<template>
  <section v-if="!compact || items.length" :class="compact ? 'checklist-compact' : 'car-panel checklist-panel'" :aria-labelledby="compact ? undefined : `checklist-${trip.id}`">
    <h3 v-if="compact" class="companion-label">Packing</h3>
    <header v-else class="stay-head">
      <h3 :id="`checklist-${trip.id}`" tabindex="-1">Packing</h3>
      <span class="muted-note">{{ items.length ? 'Tick what you have' : 'What does everyone need?' }}</span>
    </header>

    <ul v-if="items.length" class="car-list check-list">
      <li v-for="i in items" :key="i.id" :data-item="i.id">
        <div class="check-main">
          <button
            v-if="me"
            type="button"
            class="check-tick"
            :aria-pressed="i.have.includes(me)"
            :aria-label="`I have ${i.text}`"
            @click="emit('act', { kind: 'tick', itemId: i.id, have: !i.have.includes(me) })"
          >
            <AppIcon v-if="i.have.includes(me)" name="check" :size="14" />
          </button>
          <span class="check-text">
            <strong>{{ i.text }}</strong>
            <span class="muted-note">{{ countText(i) }}</span>
          </span>
        </div>
        <button
          v-if="!compact && me && (me === i.addedBy || me === trip.proposerId)"
          type="button"
          class="ghost icon-only small-btn"
          :aria-label="`Remove ${i.text}`"
          :disabled="busy"
          @click="emit('act', { kind: 'remove', itemId: i.id })"
        >
          <AppIcon name="close" :size="14" />
        </button>
      </li>
    </ul>

    <template v-if="!compact && me">
      <div v-if="trip.checklist.length === 0">
        <button type="button" class="ghost small-btn" :disabled="busy" @click="emit('act', { kind: 'add', tripId: trip.id, items: [...STARTER_CHECKLIST] })">Add the usual four</button>
        <span class="muted-note"> {{ STARTER_CHECKLIST.join(', ') }}</span>
      </div>
      <form v-if="trip.checklist.length < MAX_CHECKLIST_ITEMS" class="car-form" @submit.prevent="add">
        <input :id="`checklist-add-${trip.id}`" v-model="text" :maxlength="MAX_ITEM_TEXT" aria-label="Add an item to pack" placeholder="Goggles, sunscreen…" />
        <button type="submit" class="primary small-btn" :disabled="busy || !text.trim()">Add</button>
      </form>
    </template>
  </section>
</template>
