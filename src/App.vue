<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import AccountDialog from './components/AccountDialog.vue'
import AppIcon from './components/AppIcon.vue'
import AvailabilityTimeline from './components/AvailabilityTimeline.vue'
import BestWindows from './components/BestWindows.vue'
import ErrorBoundary from './components/ErrorBoundary.vue'
import CrewSheet from './components/CrewSheet.vue'
import AppToasts from './components/AppToasts.vue'
import MarkDaysSheet from './components/MarkDaysSheet.vue'
import TripCompanion from './components/TripCompanion.vue'
import TripCountdown from './components/TripCountdown.vue'
import TripsTab, { type TripsView } from './components/TripsTab.vue'
import WelcomeCard from './components/WelcomeCard.vue'
import { HOLIDAYS, KEY_DATES, SEASON } from './config/calendar'
import { type Area, RESORTS } from './config/resorts'
import { boardResort, companionActive, nextOnTrip } from './lib/countdown'
import { type Day, eachDay, formatDayMonth, formatLong, todayLocal } from './lib/dates'
import { memberBadges } from './lib/badges'
import { useToday } from './lib/today'
import { bestWindows, countByDay, markDay, type Person, type TripWindow } from './lib/overlap'
import { type BestDraft, bestDraft, draftMessage } from './lib/draft'
import { type Step, nextStep, readyToMarkOn } from './lib/nextStep'
import { MAX_PEOPLE } from './lib/rules'
import { inviteMessage, markNudgeMessage } from './lib/share'
import { loadSnapshot, saveSnapshot, sinceLastVisit, takeSnapshot } from './lib/sinceLastVisit'
import { type Range, span } from './lib/selection'
import { type Crew, type CrewPreview, type CrewStore, ERROR_COPY, inviteLink, parseInvite, type Session, storeError } from './lib/store'
import { createUndoSlot, type Undoable } from './lib/undoSlot'
import { type Answer, awaitingAnswer, type CarAction, type ChecklistAction, type LogAction, MAX_TRIP_DAYS, type StayAction, type Trip, type TripDraft, type TripStatus } from './lib/trips'
import { type Forecasts, loadForecasts } from './lib/weather'

const ResortsTab = defineAsyncComponent(() => import('./components/ResortsTab.vue'))

const props = defineProps<{ store: CrewStore; authError?: string | null }>()

const CREW_KEY = 'snow-window:crew'
const PENDING_INVITE_KEY = 'snow-window:pending-invite'
const art = `${import.meta.env.BASE_URL}art/`
const days = eachDay(SEASON.start, SEASON.end)

const session = ref<Session | null>(null)
const profile = shallowRef<Person | null>(null)
const crews = shallowRef<Crew[]>([])
const crewId = ref<string | null>(null)
const invite = ref<string | null>(null)
const preview = shallowRef<CrewPreview | null>(null)
const badInvite = ref(false)
const creating = ref(false)
const accountOpen = ref(false)
const crewOpen = ref(false)
const markOpen = ref(false)
const startError = ref<string | null>(null)

const people = shallowRef<Person[]>([])
const today = useToday()
const trips = shallowRef<Trip[]>([])
const loaded = ref(false)
/** When the board last loaded, and whether the latest refresh failed: a stale board says so. */
const lastLoadedAt = ref<Date | null>(null)
const loadFailed = ref(false)
/** The latest refresh said the session is gone; shows "Sign in again" until a refresh works. */
const signedOut = ref(false)
const staleChip = computed(() => {
  if (!loadFailed.value) return ''
  const at = lastLoadedAt.value?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return at ? `Offline · last updated ${at}` : 'Offline'
})
const busy = ref(false)
const toast = ref<{ text: string; error?: boolean } | null>(null)
/** Messages for the always-mounted live region; screen readers miss text that arrives with its own element. */
const announced = ref<string[]>([])
/** The one pending Undo (cancel, remove place, remove car, remove item) and the ids hidden while a removal waits on it. */
const undoable = shallowRef<Undoable | null>(null)
const hiddenIds = shallowRef<ReadonlySet<string>>(new Set())
const undoSlot = createUndoSlot((u) => (undoable.value = u))
function setHidden(id: string, hide: boolean) {
  const next = new Set(hiddenIds.value)
  if (hide) next.add(id)
  else next.delete(id)
  hiddenIds.value = next
}
/** The trip just suggested: its card is highlighted for a moment. */
const freshTrip = ref<string | null>(null)
const focused = ref<Day | null>(null)
const highlight = ref<{ start: Day; end: Day } | null>(null)
const forecasts = shallowRef<Forecasts | null>(null)
const forecastError = ref(false)
const resortId = ref(localStorage.getItem('snow-window:resort') ?? RESORTS[0]?.id ?? '')
function pickResort(id: string) {
  resortId.value = id
  localStorage.setItem('snow-window:resort', id)
}
async function refreshForecast() {
  try {
    forecasts.value = await loadForecasts(RESORTS, localStorage)
    forecastError.value = false
  } catch {
    forecastError.value = true
  }
}
/** Trip badges are a per-device preference, on by default. */
const BADGES_KEY = 'snow-window:badges'
const showBadges = ref(localStorage.getItem(BADGES_KEY) !== 'off')
function setShowBadges(on: boolean) {
  showBadges.value = on
  localStorage.setItem(BADGES_KEY, on ? 'on' : 'off')
}
const badges = computed(() => (showBadges.value ? memberBadges(people.value.map((p) => p.id), trips.value, today.value) : {}))
const timeline = ref<InstanceType<typeof AvailabilityTimeline> | null>(null)

const crew = computed(() => crews.value.find((c) => c.id === crewId.value) ?? null)
/** The resorts offered to this crew: those in its areas. Existing trips and the forecast still cover all of them. */
const allowed = computed(() => (crew.value ? RESORTS.filter((r) => crew.value?.regions.includes(r.area)) : RESORTS))
// A selected resort outside the crew's areas gives way to the first allowed one.
watch(
  allowed,
  (rs) => {
    if (rs.length && !rs.some((r) => r.id === resortId.value)) pickResort(rs[0]?.id ?? resortId.value)
  },
  { immediate: true },
)
/** The id of the next on trip I picked another board resort for; that trip no longer steers the board. */
const resortFor = ref(localStorage.getItem('snow-window:resort-for'))
const nextTrip = computed(() => nextOnTrip(trips.value, today.value))
const boardResortId = computed(() =>
  boardResort(resortId.value, nextTrip.value, resortFor.value, allowed.value.map((r) => r.id)),
)
/** A resort I chose myself: it beats the next trip's resort until another trip becomes the next. */
function chooseResort(id: string) {
  pickResort(id)
  const t = nextTrip.value?.id ?? null
  resortFor.value = t
  if (t) localStorage.setItem('snow-window:resort-for', t)
  else localStorage.removeItem('snow-window:resort-for')
}
const homeCity = computed(() => profile.value?.homeCity ?? null)
/** The welcome card shows with no crew, while an invite waits, or while starting another crew. */
const welcome = computed(() => Boolean(session.value) && (!crew.value || Boolean(preview.value) || creating.value))
const me = computed(() => session.value?.userId ?? '')
const editable = computed(() => new Set(profile.value ? [me.value] : []))
const mine = computed(() => people.value.filter((p) => p.id === me.value))
const counts = computed(() => countByDay(people.value))
const marked = computed(() => people.value.filter((p) => p.days.length).length)

let toastTimer: ReturnType<typeof setTimeout> | undefined
let announceTimer: ReturnType<typeof setTimeout> | undefined
function announce(text: string) {
  announced.value = [...announced.value, text]
  clearTimeout(announceTimer)
  announceTimer = setTimeout(() => (announced.value = []), 8000)
}
function say(text: string, error = false) {
  announce(text)
  toast.value = { text, error }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = null), error ? 6000 : 3500)
}

/** Moves focus once the DOM has updated; falls back to the Trips view switch when the target is gone. */
async function focusAt(selector: string) {
  await nextTick()
  const el = document.querySelector<HTMLElement>(selector) ?? document.querySelector<HTMLElement>('.trips-bar [aria-selected=true]')
  el?.focus({ preventScroll: true })
  return el
}

/** Runs one store call with the busy flag and turns failures into a toast. */
async function act<T>(run: () => Promise<T>, ok?: string): Promise<{ value: T } | null> {
  busy.value = true
  try {
    const value = await run()
    if (ok) say(ok)
    return { value }
  } catch (e) {
    say((e as Error).message, true)
    return null
  } finally {
    busy.value = false
  }
}

function selectCrew(id: string | null) {
  undoSlot.flush()
  crewId.value = id
  if (id) localStorage.setItem(CREW_KEY, id)
  else localStorage.removeItem(CREW_KEY)
  people.value = []
  trips.value = []
  loaded.value = false
  tripsPicked.value = null
  tripRange.value = null
  if (id) refresh()
}

async function loadMine() {
  ;[profile.value, crews.value] = await Promise.all([props.store.profile(), props.store.crews()])
  const saved = localStorage.getItem(CREW_KEY)
  const pick = crews.value.find((c) => c.id === crewId.value) ?? crews.value.find((c) => c.id === saved) ?? crews.value[0]
  if (pick?.id !== crewId.value) selectCrew(pick?.id ?? null)
}

/** The "Since your last visit" line, and the crews already loaded in this visit. */
const sinceLine = ref('')
const visited = new Set<string>()
watch(crewId, () => { sinceLine.value = '' })
/** Compares with the snapshot saved by the previous visit on the crew's first load only, so the line stays put while polls run; later loads and hiding save the current board for the next visit. */
function trackVisit(id: string) {
  if (!visited.has(id)) {
    visited.add(id)
    const prev = loadSnapshot(localStorage, id)
    sinceLine.value = sinceLastVisit(prev, people.value, trips.value, me.value)
    if (prev) return
  }
  saveSnapshot(localStorage, id, takeSnapshot(people.value, trips.value))
}

let lastLoadError = ''
async function refresh() {
  const id = crewId.value
  if (!id) return
  try {
    const board = await props.store.loadCrew(id)
    if (id !== crewId.value) return
    people.value = board.people
    trips.value = board.trips
    trackVisit(id)
    const first = !loaded.value
    loaded.value = true
    lastLoadedAt.value = new Date()
    loadFailed.value = false
    signedOut.value = false
    lastLoadError = ''
    if (first) {
      await nextTick()
      const today = todayLocal()
      const inSeason = today > SEASON.start && today <= SEASON.end
      // Open on the crew's action: the next live trip, else the first day everyone is free, else today.
      const upcoming = trips.value.filter((t) => t.status !== 'cancelled' && t.end >= today).sort((a, b) => a.start.localeCompare(b.start))[0]
      const shared = bestWindows(SEASON, counts.value, marked.value).windows.filter((w) => w.end >= today).sort((a, b) => a.start.localeCompare(b.start))[0]
      const begin = upcoming?.start ?? shared?.start ?? (inSeason ? today : SEASON.start)
      timeline.value?.scrollToDay(begin, false)
    }
  } catch (e) {
    // The poll retries every 30s: say each distinct failure once.
    loadFailed.value = true
    const message = (e as Error).message
    signedOut.value = message === ERROR_COPY.not_signed_in
    if (message !== lastLoadError) say(`Couldn't load the crew: ${message}`, true)
    lastLoadError = message
  }
}

async function start() {
  startError.value = null
  try {
    session.value = await props.store.session()
    await loadMine()
  } catch (e) {
    startError.value = (e as Error).message
    return
  }
  const code = parseInvite(location.hash) ?? localStorage.getItem(PENDING_INVITE_KEY)
  localStorage.removeItem(PENDING_INVITE_KEY)
  if (code) {
    history.replaceState(null, '', location.pathname + location.search)
    await openInvite(code)
  }
}

/** Sign-in from an invite leaves the page (email link, Google): keep the invite so the return lands in the crew. */
function keepInviteAcrossRedirect() {
  if (invite.value && props.store.kind === 'shared') localStorage.setItem(PENDING_INVITE_KEY, invite.value)
}

/** Re-runs the start (a fresh session) without a page reload, then reloads the board. */
async function signInAgain() {
  lastLoadError = ''
  await start()
  if (!startError.value) await refresh()
}

async function openInvite(code: string) {
  const res = await act(() => props.store.preview(code))
  if (!res) return
  const found = res.value
  const already = found && crews.value.find((c) => c.id === found.id)
  if (already) {
    selectCrew(already.id)
    say(`You're already in ${already.name}.`)
  } else if (found) {
    invite.value = code
    preview.value = found
  } else badInvite.value = true
}

async function saveProfileIfNeeded(name: string, emoji: string) {
  if (!profile.value) await props.store.saveProfile(name, emoji)
}

async function createCrew(name: string, emoji: string, crewName: string) {
  const res = await act(async () => {
    await saveProfileIfNeeded(name, emoji)
    return props.store.createCrew(crewName)
  })
  if (!res) return
  const id = res.value
  creating.value = false
  badInvite.value = false
  await loadMine()
  selectCrew(id)
  say('Crew made. Copy the invite link and send it to your friends.')
}

async function joinCrew(name: string, emoji: string) {
  const code = invite.value
  if (!code) return
  const res = await act(async () => {
    await saveProfileIfNeeded(name, emoji)
    return props.store.joinCrew(code)
  })
  if (!res) return
  const id = res.value
  const joined = preview.value?.name
  cancelWelcome()
  await loadMine()
  selectCrew(id)
  say(`You're in ${joined}. Tap or drag across your row to mark the days you can go.`)
}

function cancelWelcome() {
  creating.value = false
  preview.value = null
  invite.value = null
  badInvite.value = false
}

/** Counts my day saves, so only the latest one's answer replaces the board. */
let daySave = 0
/**
 * Saves my new days as a change (what I added, what I cleared), never the whole list:
 * a second device of mine, or a board older than the last poll, then merges instead of
 * overwriting. The answer is my days as stored, so the other device's edits show at once.
 */
async function change(id: string, next: Day[]) {
  if (id !== me.value) return
  const before = people.value
  const had = before.find((p) => p.id === id)?.days ?? []
  const add = next.filter((d) => !had.includes(d))
  const remove = had.filter((d) => !next.includes(d))
  if (!add.length && !remove.length) return
  const mySave = ++daySave
  people.value = before.map((p) => (p.id === id ? { ...p, days: next } : p))
  try {
    const days = await props.store.changeDays(add, remove)
    if (mySave === daySave) people.value = people.value.map((p) => (p.id === id ? { ...p, days } : p))
  } catch (e) {
    people.value = before
    say(`Not saved: ${(e as Error).message}`, true)
  }
}

/** A tap in the Mark days sheet: flips one day of mine and saves it like a board edit. */
function toggleMine(day: Day) {
  const have = mine.value[0]?.days ?? []
  void change(me.value, have.includes(day) ? have.filter((d) => d !== day) : [...have, day].sort())
}

/** A Mark days shortcut. Clear all offers Undo, which puts back the days it cleared. */
function setMine(next: Day[], undoText?: string) {
  const have = mine.value[0]?.days ?? []
  void change(me.value, next)
  if (!undoText) return
  const cleared = have.filter((d) => !next.includes(d))
  undoSlot.show({
    text: undoText,
    undo: () => void change(me.value, [...new Set([...(mine.value[0]?.days ?? []), ...cleared])].sort()),
  })
}

const crewUrl = computed(() => (crew.value ? inviteLink(location.origin + location.pathname, crew.value.inviteCode) : ''))

async function copyInvite() {
  if (!crew.value) return
  const link = crewUrl.value
  try {
    await navigator.clipboard.writeText(inviteMessage(crew.value.name, link))
    say('Invite message copied. Anyone who opens it can join the crew.')
  } catch {
    window.prompt('Copy this invite message:', inviteMessage(crew.value.name, link))
  }
}

const unmarked = computed(() => (people.value.length >= 2 ? people.value.filter((p) => !p.days.length) : []))

async function copyMarkNudge() {
  const text = markNudgeMessage(unmarked.value, crewUrl.value)
  try {
    await navigator.clipboard.writeText(text)
    say('Nudge copied. Paste it in the crew chat.')
  } catch {
    window.prompt('Copy this nudge:', text)
  }
}

async function setRegions(regions: Area[]) {
  const id = crewId.value
  if (id && (await act(() => props.store.setCrewRegions(id, regions)))) await loadMine()
}
async function renameCrew(name: string) {
  const id = crewId.value
  if (id && await act(() => props.store.renameCrew(id, name), 'Renamed.')) await loadMine()
}

async function resetInvite() {
  const id = crewId.value
  if (!id || !window.confirm('Make a new invite link? The old link stops working.')) return
  if (await act(() => props.store.resetInvite(id), 'New link made. The old one no longer works.')) await loadMine()
}

async function removeMember(p: Person) {
  const id = crewId.value
  if (!id || !window.confirm(`Remove ${p.name} from the crew? Their suggestions and answers here go too.`)) return
  if (await act(() => props.store.removeMember(id, p.id), `${p.name} is out of the crew.`)) await refresh()
}

async function leaveCrew() {
  const c = crew.value
  if (!c || !window.confirm(`Leave ${c.name}? Your suggestions and answers there go too.`)) return
  if (!(await act(() => props.store.leaveCrew(c.id), `You left ${c.name}.`))) return
  crewOpen.value = false
  selectCrew(null)
  await loadMine()
}

async function saveProfile(name: string, emoji: string, city: string | null) {
  const saved = await act(async () => {
    await props.store.saveProfile(name, emoji)
    if (city !== (profile.value?.homeCity ?? null)) await props.store.setHomeCity(city)
  }, 'Saved.')
  if (!saved) return
  profile.value = await props.store.profile()
  await refresh()
}

async function saveAccount(email: string) {
  const done = await act(
    () => props.store.saveAccount(email),
    props.store.kind === 'shared' ? 'Check your email and open the link to finish saving.' : 'Saved.',
  )
  if (!done) return
  session.value = await props.store.session()
  accountOpen.value = false
}

async function signIn(email: string) {
  if (!(await act(() => props.store.signIn(email)))) return
  keepInviteAcrossRedirect()
  accountOpen.value = false
  if (props.store.kind === 'shared') say('Check your email for the sign-in link.')
  else {
    await start()
    // Signed in from an invite: if that account was already in the crew, land in it.
    const back = preview.value && crews.value.find((c) => c.id === preview.value?.id)
    if (back) {
      cancelWelcome()
      selectCrew(back.id)
      say(`Welcome back to ${back.name}.`)
    }
  }
}

async function google(mode: 'save' | 'signin') {
  // Success leaves the page for Google; only a failure comes back here.
  keepInviteAcrossRedirect()
  await act(() => props.store.google(mode))
}

async function signOut() {
  if (!(await act(() => props.store.signOut()))) return
  accountOpen.value = false
  localStorage.removeItem(CREW_KEY)
  crewId.value = null
  people.value = []
  trips.value = []
  await start()
}

function pickCrew(id: string) {
  crewOpen.value = false
  if (id !== crewId.value) selectCrew(id)
}
function newCrew() {
  crewOpen.value = false
  creating.value = true
}
function openAccount() {
  crewOpen.value = false
  accountOpen.value = true
}

type Tab = 'board' | 'windows' | 'trips' | 'resorts'
const TABS: { id: Tab; label: string; short: string; icon: 'board' | 'calendar' | 'mountain' | 'snow' }[] = [
  { id: 'board', label: 'Board', short: 'Board', icon: 'board' },
  { id: 'windows', label: 'Snow windows', short: 'Windows', icon: 'calendar' },
  { id: 'trips', label: 'Trips', short: 'Trips', icon: 'snow' },
  { id: 'resorts', label: 'Resorts', short: 'Resorts', icon: 'mountain' },
]
const tab = ref<Tab>('board')

/** Jump to a day on the board, from any tab. */
async function showOnBoard(day: Day, range?: { start: Day; end: Day }) {
  tab.value = 'board'
  highlight.value = range ?? null
  focused.value = day
  await nextTick()
  timeline.value?.scrollToDay(day)
}

function pickWindow(w: TripWindow) {
  showOnBoard(w.start, { start: w.start, end: w.end })
}

const openTrips = computed(() => trips.value.filter((t) => t.status !== 'cancelled').length)
// Trips opens on Answer when there is something to answer, otherwise on Suggest.
const waiting = computed(() => awaitingAnswer(trips.value, me.value))
const waitingText = computed(() => `${waiting.value} ${waiting.value === 1 ? 'trip' : 'trips'} waiting for your answer`)
const tripsPicked = ref<TripsView | null>(null)
const tripsView = computed<TripsView>(() => tripsPicked.value ?? (openTrips.value ? 'answer' : 'suggest'))
const tripRange = ref<Range | null>(null)

function answerTrips() {
  tripsPicked.value = 'answer'
  tab.value = 'trips'
}

/** The next on trip once it is within the companion's 16 days; the small countdown shows before that. */
const companionTrip = computed(() => {
  const next = nextTrip.value
  return next && companionActive(next, today.value) ? next : null
})
async function openTrip(id: string) {
  answerTrips()
  await focusAt(`${tripSel(id)} h3`)
}

const draft = computed(() =>
  bestDraft(SEASON, counts.value, marked.value, allowed.value, forecasts.value, today.value),
)

const step = computed(() => {
  const state = {
    people: people.value.length,
    marked: marked.value,
    iMarked: mine.value.some((p) => p.days.length > 0),
    waiting: waiting.value,
    hasWindow: bestWindows(SEASON, counts.value, marked.value).windows.length > 0,
    trips: trips.value,
    draft: draft.value,
    ready: readyToMarkOn(trips.value, people.value.map((p) => p.id), me.value, Date.now()),
  }
  return nextStep(state)
})

watch(
  () => step.value?.text,
  (text) => text && announce(text),
)

function runStep({ kind, tripId }: Step) {
  if (kind === 'markOn' && tripId) void setStatus(tripId, me.value, 'on')
  else if (kind === 'answer') answerTrips()
  else if (kind === 'mark') markOpen.value = true
  else if (kind === 'nudge') copyInvite()
  else if (kind === 'windows') tab.value = 'windows'
  else if (kind === 'suggest') {
    if (draft.value) openDraft(draft.value)
    else {
      tripsPicked.value = 'suggest'
      tab.value = 'trips'
    }
  }
}

/** Opens the suggest form with the draft's dates and resort filled in. */
function openDraft(d: BestDraft) {
  chooseResort(d.resortId)
  tripRange.value = { start: d.start, end: d.end }
  tripsPicked.value = 'suggest'
  tab.value = 'trips'
}

async function copyDraft(d: BestDraft) {
  const text = draftMessage(d, crewUrl.value)
  try {
    await navigator.clipboard.writeText(text)
    say('Copied. Paste it in the crew chat.')
  } catch {
    window.prompt('Copy this line:', text)
  }
}

function suggestFrom(w: TripWindow) {
  tripRange.value = span(w.start, w.end, MAX_TRIP_DAYS)
  tripsPicked.value = 'suggest'
  tab.value = 'trips'
}

async function tripAction<T>(run: () => Promise<T>, ok?: string) {
  const res = await act(run, ok)
  if (res) await refresh()
  return res
}

const tripOf = (has: (t: Trip) => boolean) => trips.value.find(has)?.id
const tripSel = (id: string) => `[data-trip="${id}"]`
let freshTimer: ReturnType<typeof setTimeout> | undefined
async function showNewTrip(id: string) {
  freshTrip.value = id
  clearTimeout(freshTimer)
  freshTimer = setTimeout(() => (freshTrip.value = null), 2500)
  const heading = await focusAt(`${tripSel(id)} h3`)
  const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  heading?.scrollIntoView?.({ block: 'center', behavior: smooth ? 'smooth' : 'auto' })
}

async function createTrip(_personId: string, draft: TripDraft) {
  const id = crewId.value
  if (!id) return
  const res = await tripAction(() => props.store.createTrip(id, draft), 'Suggested. The crew can answer now.')
  if (!res) return
  tripRange.value = null
  tripsPicked.value = 'answer'
  await showNewTrip(res.value)
}
const respond = (tripId: string, _personId: string, answer: Answer) => tripAction(() => props.store.respond(tripId, answer))
async function setStatus(tripId: string, _personId: string, status: TripStatus) {
  const before = trips.value.find((t) => t.id === tripId)?.status
  const res = await tripAction(() => props.store.setTripStatus(tripId, status), status === 'on' ? "It's on! Everyone can see it." : undefined)
  // The button that was pressed is replaced (or the card is gone): land on the card heading.
  if (!res) return
  if (status === 'cancelled' && before && before !== 'cancelled') {
    announce('Trip cancelled.')
    undoSlot.show({ text: 'Trip cancelled.', undo: () => void setStatus(tripId, _personId, before) })
  }
  await focusAt(`${tripSel(tripId)} h3`)
}

/** Hides a removal at once and runs the store call only when its Undo toast ends: removing loses votes and seat claims. */
async function removeLater(id: string, tripId: string | undefined, text: string, run: () => Promise<unknown>) {
  setHidden(id, true)
  announce(text)
  undoSlot.show({
    text,
    undo: () => setHidden(id, false),
    commit: async () => {
      await tripAction(run)
      setHidden(id, false)
    },
  })
  if (tripId) await focusAt(`${tripSel(tripId)} h3`)
}

async function stayDone(a: StayAction, res: unknown) {
  if (!res) return
  if (a.kind === 'add') await focusAt(`#stay-${a.tripId}`)
  else if (a.kind === 'book') await focusAt(a.stayId ? `${tripSel(a.tripId)} li.booked [data-book]` : `#stay-${a.tripId}`)
}

async function stayAction(a: StayAction) {
  await stayDone(a, await runStay(a))
}
function runStay(a: StayAction) {
  const s = props.store
  switch (a.kind) {
    case 'prefs':
      return tripAction(() => s.setStayPrefs(a.tripId, a.budget, a.driving))
    case 'add':
      return tripAction(() => s.addStays(a.tripId, a.stays), a.stays.length === 1 ? 'Place added.' : `${a.stays.length} places added.`)
    case 'remove':
      return removeLater(a.stayId, tripOf((t) => t.stays.some((x) => x.id === a.stayId)), 'Place removed.', () => s.removeStay(a.stayId))
    case 'vote':
      return tripAction(() => s.voteStay(a.stayId, a.vote))
    case 'book':
      return tripAction(() => s.bookStay(a.tripId, a.stayId), a.stayId ? 'Marked as booked.' : undefined)
  }
}

async function carAction(a: CarAction) {
  const s = props.store
  const res = await (() => {
    switch (a.kind) {
      case 'offer':
        return tripAction(() => s.offerCar(a.tripId, a.seats, a.note), 'Car offered.')
      case 'remove':
        return removeLater(a.carId, tripOf((t) => t.cars.some((x) => x.id === a.carId)), 'Car removed.', () => s.removeCar(a.carId))
      case 'claim':
        return tripAction(() => s.claimSeat(a.carId), 'Seat taken.')
      case 'leave':
        return tripAction(() => s.leaveSeat(a.carId))
    }
  })()
  if (res && a.kind === 'offer') await focusAt(`#cars-${a.tripId}`)
}

async function checklistAction(a: ChecklistAction) {
  const s = props.store
  switch (a.kind) {
    case 'add': {
      const res = await tripAction(() => s.addChecklistItems(a.tripId, a.items), a.items.length === 1 ? 'Item added.' : `${a.items.length} items added.`)
      if (res) await focusAt(`#checklist-add-${a.tripId}`)
      return
    }
    case 'remove':
      return removeLater(a.itemId, tripOf((t) => t.checklist.some((x) => x.id === a.itemId)), 'Item removed.', () => s.removeChecklistItem(a.itemId))
    case 'tick':
      return tripAction(() => s.tickChecklistItem(a.itemId, a.have))
  }
}

function logAction(a: LogAction) {
  const s = props.store
  if (a.kind === 'rate') return tripAction(() => s.rateTrip(a.tripId, a.stars, a.line), a.line.trim() ? 'Verdict saved.' : undefined)
  return tripAction(() => s.setTripAlbum(a.tripId, a.url), a.url ? 'Album link saved.' : 'Album link removed.')
}

function useResort(id: string) {
  chooseResort(id)
  tab.value = 'board'
}

async function onTabKey(e: KeyboardEvent) {
  const i = TABS.findIndex((t) => t.id === tab.value)
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
  if (!step) return
  const next = TABS[(i + step + TABS.length) % TABS.length]
  if (!next) return
  tab.value = next.id
  await nextTick()
  document.getElementById(`tab-${next.id}`)?.focus()
}

const focusInfo = computed(() => {
  const d = focused.value
  if (!d) return null
  const free = people.value.filter((p) => p.days.includes(d))
  const weather = allowed.value.flatMap((r) => {
    const w = forecasts.value?.[r.id]?.[d]
    return w ? [{ resort: r, w }] : []
  }).sort((a, b) => b.w.snowCm - a.w.snowCm)
  return { day: d, mark: markDay(d), free, weather }
})

// The day strip is plain text; its summary goes through the always-mounted status region.
watch(focusInfo, (f, old) => {
  if (f && f.day !== old?.day) announce(`${formatLong(f.day)}: ${f.free.length} of ${people.value.length} free`)
})

// Someone else's edits show up within half a minute, and at once when you come back to the tab.
let poll: ReturnType<typeof setInterval> | undefined
let weatherPoll: ReturnType<typeof setInterval> | undefined
const onVisible = () => {
  if (document.visibilityState !== 'visible') return
  refresh()
  refreshForecast()
}
const onHash = () => {
  const code = parseInvite(location.hash)
  if (!code || !session.value) return
  history.replaceState(null, '', location.pathname + location.search)
  openInvite(code)
}

/** A removal waiting on Undo is committed when the page is left or hidden, so it isn't lost. */
const flushNow = () => undoSlot.flush()
function flushOnHide() {
  if (document.visibilityState !== 'hidden') return
  undoSlot.flush()
  if (crewId.value && visited.has(crewId.value) && loaded.value) saveSnapshot(localStorage, crewId.value, takeSnapshot(people.value, trips.value))
}

/** A promise nobody caught: log it, and tell the crew once per visit that something failed. */
let toldRejection = false
function onRejection(e: PromiseRejectionEvent) {
  console.error(e.reason)
  if (toldRejection) return
  toldRejection = true
  say('Something went wrong in the background. If the board looks stale, reload.', true)
}

onMounted(async () => {
  window.addEventListener('unhandledrejection', onRejection)
  refreshForecast()
  weatherPoll = setInterval(refreshForecast, 30 * 60_000)
  await start()
  if (props.authError) say(storeError(props.authError).message, true)
  poll = setInterval(refresh, 30_000)
  document.addEventListener('visibilitychange', onVisible)
  document.addEventListener('visibilitychange', flushOnHide)
  window.addEventListener('pagehide', flushNow)
  window.addEventListener('hashchange', onHash)
})
onBeforeUnmount(() => {
  clearInterval(poll)
  clearInterval(weatherPoll)
  document.removeEventListener('visibilitychange', onVisible)
  document.removeEventListener('visibilitychange', flushOnHide)
  window.removeEventListener('pagehide', flushNow)
  window.removeEventListener('hashchange', onHash)
  window.removeEventListener('unhandledrejection', onRejection)
  undoSlot.dispose()
})
</script>

<template>
  <div class="shell">
    <header class="topbar">
      <div class="masthead">
        <picture class="mountain-print">
          <source media="(max-width: 512px)" :srcset="`${art}spanish-mountains@512.png`" />
          <img :src="`${art}spanish-mountains.png`" alt="" />
        </picture>
        <img class="masthead-sun" :src="`${art}sun@512.png`" alt="" width="512" height="512" />
        <div class="brand">
          <h1><img :src="`${art}logo-wordmark@512.png`" :srcset="`${art}logo-wordmark@512.png 512w, ${art}logo-wordmark.png 2048w`" sizes="(max-width: 760px) 230px, 350px" alt="Snow Window" /></h1>
          <p class="tagline">December 2026 – April 2027</p>
        </div>
        <div v-if="session && profile" class="account-bar">
          <button v-if="crew && !welcome" type="button" class="crew-button" aria-haspopup="dialog" @click="crewOpen = true">
            <span class="crew-faces" aria-hidden="true">
              <span v-for="p in people.slice(0, 3)" :key="p.id">{{ p.emoji }}</span>
            </span>
            <span class="crew-button-name">{{ crew.name }}</span>
            <small class="crew-button-count">{{ people.length || crew.members }}</small>
          </button>
          <button type="button" class="me-button" :aria-label="`Your profile: ${profile.name}`" @click="accountOpen = true">
            <span class="avatar">{{ profile.emoji }}</span>
            <span v-if="session.guest" class="me-guest">Guest</span>
          </button>
        </div>
      </div>
      <div v-if="crew && !welcome" class="tabs" role="tablist" aria-label="Views" @keydown="onTabKey">
        <button
          v-for="t in TABS"
          :id="`tab-${t.id}`"
          :key="t.id"
          type="button"
          role="tab"
          class="tab"
          :aria-selected="tab === t.id"
          :aria-controls="`panel-${t.id}`"
          :tabindex="tab === t.id ? 0 : -1"
          @click="tab = t.id"
        >
          <AppIcon :name="t.icon" />
          <span class="tab-long">{{ t.label }}</span>
          <span class="tab-short" aria-hidden="true">{{ t.short }}</span>
          <span v-if="t.id === 'trips' && waiting" class="tab-count" :title="waitingText" role="img" :aria-label="waitingText">{{ waiting }}</span>
        </button>
      </div>
    </header>

    <ErrorBoundary>
    <main class="stage">
      <p v-if="signedOut" class="welcome-warn signed-out" role="alert">
        You were signed out.
        <button type="button" class="link-button" @click="signInAgain">Sign in again</button>
      </p>
      <section v-if="startError" class="welcome">
        <div class="welcome-card">
          <h2>Couldn't start</h2>
          <p class="welcome-lead">{{ startError }}</p>
          <div class="welcome-actions"><button type="button" class="primary" @click="start">Try again</button></div>
        </div>
      </section>

      <p v-else-if="!session" class="loading">Loading…</p>

      <WelcomeCard
        v-else-if="welcome"
        :key="preview?.id ?? 'new'"
        :profile="profile"
        :preview="preview"
        :bad-invite="badInvite"
        :can-cancel="Boolean(crew)"
        :busy="busy"
        @create="createCrew"
        @join="joinCrew"
        @cancel="cancelWelcome"
        @account="accountOpen = true"
      />

      <template v-else-if="crew">
      <!-- Board: kept mounted so the timeline keeps its scroll position -->
      <section v-show="tab === 'board'" id="panel-board" class="panel board-panel" role="tabpanel" aria-labelledby="tab-board">
        <div class="board">
          <div v-if="step" class="trip-nudge">
            <span>{{ step.text }}</span>
            <button v-if="step.button" type="button" class="primary" @click="runStep(step)">{{ step.button }}</button>
          </div>
          <div v-if="sinceLine" class="since">
            <span>{{ sinceLine }}</span>
            <button type="button" class="ghost" aria-label="Dismiss" @click="sinceLine = ''">×</button>
          </div>
          <div v-if="unmarked.length" class="unmarked">
            <span class="unmarked-names">Not marked yet: {{ unmarked.map((p) => `${p.emoji} ${p.name}`).join(', ') }}</span>
            <button type="button" class="ghost" @click="copyMarkNudge"><AppIcon name="copy" :size="15" /> Copy nudge</button>
          </div>
          <!-- A near trip's companion stays up under the strip: a next step elsewhere must not hide it. -->
          <TripCompanion
            v-if="companionTrip"
            :trip="companionTrip"
            :today="today"
            :forecasts="forecasts"
            :people="people"
            :me="me"
            :busy="busy"
            :hidden="hiddenIds"
            @open="openTrip"
            @checklist="checklistAction"
          />
          <TripCountdown v-if="!step && !companionTrip" :trips="trips" :forecasts="forecasts" />
          <div class="board-top">
            <h2 class="board-title">Availability board</h2>
            <button type="button" class="invite-button" :disabled="people.length >= MAX_PEOPLE" @click="copyInvite">
              <AppIcon name="plus" /> Invite
            </button>
            <details class="board-key">
              <summary>Calendar key</summary>
              <div class="legend">
              <span><i class="sw sw-weekend" /> Weekend</span>
              <span><i class="sw sw-holiday" /> Holiday</span>
              <span v-for="k in KEY_DATES" :key="k.name"><i class="sw sw-key" /> {{ k.name }}</span>
              <span><i class="sw sw-free" /> You</span>
              <span><i class="sw sw-others" /> Others</span>
              <span><i class="sw sw-all" /> Everyone free</span>
              <span><i class="sw sw-fresh"><AppIcon name="snow" :size="10" /></i> Fresh snow</span>
            </div>
            </details>
            <span class="stale" aria-live="polite">{{ staleChip }}</span>
            <span v-if="store.kind === 'local'" class="demo">Demo: saved in this browser only</span>
          </div>
          <AvailabilityTimeline
            ref="timeline"
            :days="days"
            :people="people"
            :editable="editable"
            :counts="counts"
            :focused="focused"
            :highlight="highlight"
            :resort-id="boardResortId"
            :resorts="allowed"
            :forecast="forecasts?.[boardResortId] ?? null"
            :badges="badges"
            @resort="chooseResort"
            @change="change"
            @focus="(d) => (focused = d)"
            @manage="accountOpen = true"
            @mark="markOpen = true"
          />

          <section v-if="focusInfo" class="day-strip" :aria-label="formatLong(focusInfo.day)">
            <div class="day-strip-who">
              <h3>{{ formatLong(focusInfo.day) }}</h3>
              <span v-if="focusInfo.mark.holiday" class="tag holiday-tag">{{ focusInfo.mark.holiday }}</span>
              <span v-if="focusInfo.mark.keyDate" class="tag key-tag">{{ focusInfo.mark.keyDate }}</span>
              <span class="day-strip-free">
                <strong>{{ focusInfo.free.length }} of {{ people.length }}</strong> free<template v-if="focusInfo.free.length">:</template>
                <span v-for="p in focusInfo.free" :key="p.id" class="who">{{ p.emoji }} {{ p.name }}</span>
              </span>
              <button type="button" class="ghost icon-only day-strip-close" aria-label="Close day details" @click="focused = null">
                <AppIcon name="close" />
              </button>
            </div>
            <ul v-if="focusInfo.weather.length" class="day-strip-snow">
              <li v-for="x in focusInfo.weather" :key="x.resort.id" :class="{ fresh: x.w.snowCm >= 5 }">
                <AppIcon :name="x.w.kind" :size="16" />
                <span class="fc-resort">{{ x.resort.name }}</span>
                <span class="fc-num">{{ x.w.snowCm ? `${x.w.snowCm} cm` : '–' }}</span>
                <span class="fc-num muted">{{ x.w.tMin }}°/{{ x.w.tMax }}°</span>
              </li>
            </ul>
            <p v-else class="muted-note">No forecast yet: forecasts reach 16 days ahead.</p>
          </section>
          <section v-else-if="people.length < 2" class="solo-band">
            <img :src="`${art}rufus-snowboard@512.png`" alt="" width="96" height="96" />
            <div>
              <h3>Bring the crew</h3>
              <p>Copy the invite link and send it to the people you ski with. Mark your own free days meanwhile: tap a day in your row, or drag across a stretch.</p>
            </div>
            <button type="button" class="primary" @click="copyInvite">Copy invite link</button>
          </section>
          <p v-else class="board-hint">
            Tap or drag across your row to mark free days.
            <span class="hint-more">They're the same in every crew. Tap any day for who's free and the snow.
            <em>Snow windows</em> lists the best stretches.</span>
          </p>
        </div>

      </section>
      <section v-if="tab === 'windows'" id="panel-windows" class="panel split" role="tabpanel" aria-labelledby="tab-windows">
        <BestWindows :counts="counts" :people="marked" :waiting="people.length - marked" :draft="draft" @pick="pickWindow" @suggest="suggestFrom" @draft="draft && openDraft(draft)" @copy-draft="draft && copyDraft(draft)" />
        <section class="holidays">
          <h2>Holidays &amp; dates</h2>
          <ul>
            <li v-for="h in HOLIDAYS" :key="h.date">
              <button type="button" @click="showOnBoard(h.date)">
                <span class="hdate">{{ formatLong(h.date) }}</span> {{ h.name }}
                <small>{{ h.scope }}</small>
              </button>
            </li>
            <li v-for="k in KEY_DATES" :key="k.name">
              <button type="button" @click="showOnBoard(k.start, { start: k.start, end: k.end })">
                <span class="hdate key">{{ formatDayMonth(k.start) }} – {{ formatDayMonth(k.end) }}</span> {{ k.name }}
              </button>
            </li>
          </ul>
        </section>
      </section>

      <section v-if="tab === 'trips'" id="panel-trips" class="panel" role="tabpanel" aria-labelledby="tab-trips">
        <TripsTab
          :view="tripsView"
          :trips="trips"
          :days="days"
          :people="people"
          :editable="editable"
          :mine="mine"
          :counts="counts"
          :forecasts="forecasts"
          :resort-id="boardResortId"
          :resorts="allowed"
          :home-city="homeCity"
          :range="tripRange"
          :busy="busy"
          :fresh="freshTrip"
          :hidden="hiddenIds"
          :crew-name="crew?.name ?? ''"
          :crew-url="crewUrl"
          @view="(v) => (tripsPicked = v)"
          @range="(r) => (tripRange = r)"
          @create="createTrip"
          @respond="respond"
          @status="setStatus"
          @show="(r) => showOnBoard(r.start, r)"
          @announce="announce"
          @stay="stayAction"
          @car="carAction"
          @checklist="checklistAction"
          @log="logAction"
          @account="openAccount"
        />
      </section>

      <section v-if="tab === 'resorts'" id="panel-resorts" class="panel scroll-panel" role="tabpanel" aria-labelledby="tab-resorts">
        <ResortsTab :forecasts="forecasts" :resort-id="boardResortId" :resorts="allowed" :home-city="homeCity" :error="forecastError" :trips="trips" @use="useResort" @account="accountOpen = true" />
        <p class="credits">
          Weather from <a href="https://open-meteo.com/" rel="noopener" target="_blank">Open-Meteo</a>, 16 days ahead, refreshed every 30 minutes.
          Webcams open on each resort's own site.
          Crews hold up to {{ MAX_PEOPLE }} people; anyone with a crew's invite link can join it.
        </p>
      </section>
      </template>
    </main>
    </ErrorBoundary>

    <MarkDaysSheet
      v-if="session && profile"
      :open="markOpen"
      :days="days"
      :mine="mine[0]?.days ?? []"
      :counts="counts"
      @close="markOpen = false"
      @toggle="toggleMine"
      @set="setMine"
    >
      <AppToasts :undoable="undoable" :toast="toast" @undo="undoSlot.undo()" />
    </MarkDaysSheet>

    <CrewSheet
      v-if="session && crew"
      :open="crewOpen"
      :crews="crews"
      :crew="crew"
      :people="people"
      :me="me"
      :guest="session.guest"
      :busy="busy"
      :badges="showBadges"
      @show-badges="setShowBadges"
      @close="crewOpen = false"
      @select="pickCrew"
      @create="newCrew"
      @account="openAccount"
      @rename="renameCrew"
      @regions="setRegions"
      @copy="copyInvite"
      @reset="resetInvite"
      @remove="removeMember"
      @leave="leaveCrew"
    />

    <AccountDialog
      v-if="session"
      :open="accountOpen"
      :session="session"
      :profile="profile"
      :busy="busy"
      :google="store.kind === 'shared'"
      :taken="people.filter((p) => p.id !== me)"
      @close="accountOpen = false"
      @profile="saveProfile"
      @save="saveAccount"
      @sign-in="signIn"
      @google="google"
      @sign-out="signOut"
    />

    <div class="visually-hidden" role="status" aria-live="polite" aria-atomic="false">{{ announced.join(' ') }}</div>
    <AppToasts v-if="!markOpen" :undoable="undoable" :toast="toast" @undo="undoSlot.undo()" />
  </div>
</template>
