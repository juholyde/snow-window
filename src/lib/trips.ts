import { SEASON } from '../config/calendar'
import { RESORTS } from '../config/resorts'
import { type Day, daysBetween, eachDay, formatDayMonth, formatLong, isDay } from './dates'
import type { Person } from './overlap'
import { plainText } from './rules'

/** Trip suggestions. The database enforces the same limits (…__trips.sql). */
export const MAX_TRIPS = 40
export const MAX_TRIP_DAYS = 14
export const MAX_STAYS = 8
export const MAX_SEATS = 8
export const MAX_CAR_NOTE = 80

export type Answer = 'yes' | 'maybe' | 'no'
export type TripStatus = 'open' | 'on' | 'cancelled'

export type Trip = {
  id: string
  proposerId: string
  resortId: string
  start: Day
  end: Day
  title: string | null
  note: string | null
  status: TripStatus
  createdAt: string
  responses: Record<string, Answer>
  /** What the crew wants from a place to stay; feeds the AI prompt. Set once the trip is on. */
  stayBudget: number | null
  driving: boolean | null
  stays: Stay[]
  bookedStay: string | null
  cars: Car[]
  checklist: ChecklistItem[]
  /** Once an on trip has ended: the crew's photo album, and each member's verdict. */
  albumUrl: string | null
  log: Verdict[]
}

/** A car offered once the trip is on: free passenger seats, and who took them. */
export type Car = { id: string; driverId: string; seats: number; note: string | null; riders: string[] }

/** A packing-list item on a trip that is on; `have` holds who ticked it. */
export type ChecklistItem = { id: string; addedBy: string; text: string; have: string[] }

/** One member's verdict on a trip that is over: snow stars 1-5 and a short line. */
export type Verdict = { userId: string; stars: number; line: string | null }

export type LogAction =
  | { kind: 'rate'; tripId: string; stars: number; line: string }
  | { kind: 'album'; tripId: string; url: string | null }

/** A trip that was on and has ended asks How was it? (the database allows it from the last day). */
export const isOver = (t: Pick<Trip, 'status' | 'end'>, today: Day) => t.status === 'on' && t.end < today

/** The crew's average stars, one decimal, or null before anyone rated. */
export function averageStars(log: readonly Verdict[]): number | null {
  if (!log.length) return null
  return Math.round((log.reduce((sum, v) => sum + v.stars, 0) / log.length) * 10) / 10
}

export const STARTER_CHECKLIST = ['Ski pass', 'Boots', 'Helmet', 'Snow chains']

export type ChecklistAction =
  | { kind: 'add'; tripId: string; items: string[] }
  | { kind: 'remove'; itemId: string }
  | { kind: 'tick'; itemId: string; have: boolean }

/** A place to stay, suggested once the trip is on (by hand or pasted from an AI answer). */
export type Stay = {
  id: string
  addedBy: string
  name: string
  url: string | null
  /** € per person per night. */
  price: number | null
  why: string | null
  votes: string[]
}
export type StayDraft = Pick<Stay, 'name' | 'url' | 'price' | 'why'>

export type TripDraft = {
  resortId: string
  start: Day
  end: Day
  title: string
  note: string
}

export const nights = (t: { start: Day; end: Day }) => daysBetween(t.start, t.end)

/** Fail fast on anything the database would refuse. */
export function cleanDraft(d: TripDraft): TripDraft {
  if (!RESORTS.some((r) => r.id === d.resortId)) throw new Error('Pick a resort')
  if (!isDay(d.start) || !isDay(d.end)) throw new Error('Pick the dates')
  if (d.start < SEASON.start || d.end > SEASON.end) throw new Error('Pick dates inside the season')
  if (d.end < d.start) throw new Error('The trip ends before it starts')
  if (nights(d) >= MAX_TRIP_DAYS) throw new Error(`A trip is at most ${MAX_TRIP_DAYS} days`)
  const title = plainText(d.title).trim()
  const note = plainText(d.note).trim()
  if ([...title].length > 60) throw new Error('Title is at most 60 characters')
  if ([...note].length > 500) throw new Error('Note is at most 500 characters')
  return { ...d, title, note }
}

export function cleanStay(s: StayDraft): StayDraft {
  const name = plainText(s.name).trim().replace(/\s+/g, ' ')
  if (!name || [...name].length > 80) throw new Error('Give the place a name of up to 80 characters')
  const url = s.url?.trim() || null
  if (url && (!/^https:\/\/\S+$/.test(url) || url.length > 500)) throw new Error('The link must start with https://')
  const price = s.price ?? null
  if (price !== null && !(price >= 0 && price < 10_000)) throw new Error('Price per night looks wrong')
  const why = plainText(s.why ?? '').trim() || null
  if (why && [...why].length > 300) throw new Error('The note is at most 300 characters')
  return { name, url, price, why }
}

export function cleanBudget(budget: number | null): number | null {
  if (budget === null) return null
  if (!Number.isInteger(budget) || budget < 0 || budget >= 10_000) throw new Error('Budget per night looks wrong')
  return budget
}

/** The text a crew member copies into Claude (or any chatbot) to get stay options back. */
export function stayPrompt(trip: Trip, people: readonly Person[]): string {
  const resort = RESORTS.find((r) => r.id === trip.resortId)
  const t = tally(trip, people)
  const going = t.yes.length + t.maybe.length || people.length
  const n = nights(trip)
  const on = (d: Day) => `${formatLong(d)} ${d.slice(0, 4)}`
  const lines = [
    `Find places to stay for a ski trip to ${resort?.name ?? trip.resortId} (${resort?.region ?? 'Pyrenees'}).`,
    '',
    `- Dates: check in ${on(trip.start)}, check out ${on(trip.end)} (${n} ${n === 1 ? 'night' : 'nights'}).`,
    `- Group: ${going} ${going === 1 ? 'person' : 'people'}, ideally all in one place.`,
  ]
  if (trip.stayBudget !== null) lines.push(`- Budget: about €${trip.stayBudget} per person per night.`)
  if (trip.driving === true) lines.push('- We drive up: parking matters, a short drive to the lifts is fine.')
  if (trip.driving === false) lines.push('- No car: it must be walkable to the lifts or on a ski bus line.')
  if (trip.note) lines.push(`- Our wishes: ${trip.note}`)
  lines.push(
    '',
    'Suggest 3 real places that can be booked for those dates. For each, link to the page where we can book it.',
    'Answer with only these lines, one per place, keeping the | separators:',
    '',
    'STAY | name | https://link-to-book | price in € per person per night (a number) | why it suits us, one sentence',
  )
  return lines.join('\n')
}

/** Reads `STAY | name | link | price | why` lines out of a pasted AI answer; anything else is ignored. */
export function parseStays(text: string): StayDraft[] {
  const out: StayDraft[] = []
  for (const raw of text.split(/\r?\n/)) {
    // Strip list markers ("- ", "3. ", "> ") and markdown wrappers ("**", "`") around the line.
    const line = raw.replace(/^(?:[\s>*`_-]|\d+[.)])+/, '').replace(/[\s*`_]+$/, '')
    if (!/^stay\s*\|/i.test(line)) continue
    const [, name = '', url = '', price = '', ...why] = line.split('|').map((c) => c.trim())
    const link = /https:\/\/[^\s<>)\]]+/.exec(url)?.[0] ?? null
    const num = Number.parseFloat(price.replace(/[^\d.,]/g, '').replace(',', '.'))
    out.push(cleanStay({ name, url: link, price: Number.isFinite(num) ? Math.round(num) : null, why: why.join(' | ') || null }))
  }
  if (!out.length) throw new Error('No STAY lines found. Paste the whole answer, with lines that start with STAY |')
  return out.slice(0, MAX_STAYS)
}

/** Who is free on every day of the trip, and who would miss part or all of it. */
export function coverage(t: { start: Day; end: Day }, people: readonly Person[]) {
  const days = eachDay(t.start, t.end)
  const free: Person[] = []
  const miss: Person[] = []
  for (const p of people) {
    if (!p.days.length) continue
    const set = new Set(p.days)
    ;(days.every((d) => set.has(d)) ? free : miss).push(p)
  }
  return { free, miss }
}

export type Tally = Record<Answer | 'none', Person[]>

export function tally(t: Trip, people: readonly Person[]): Tally {
  const out: Tally = { yes: [], maybe: [], no: [], none: [] }
  for (const p of people) out[t.responses[p.id] ?? 'none'].push(p)
  return out
}

/** How many of the people going have ticked an item. */
export function checklistCount(trip: Trip, item: ChecklistItem, people: readonly Person[]): { have: number; going: number } {
  const yes = tally(trip, people).yes
  return { going: yes.length, have: yes.filter((p) => item.have.includes(p.id)).length }
}

/** Everyone in the crew (at least two) has said Going, and the trip is not cancelled. */
export function allGoing(t: Trip, people: readonly Person[]): boolean {
  return t.status !== 'cancelled' && people.length >= 2 && people.every((p) => t.responses[p.id] === 'yes')
}

/** On first, then open, then cancelled; newest first within each. */
export function sortTrips(trips: readonly Trip[]): Trip[] {
  const rank: Record<TripStatus, number> = { on: 0, open: 1, cancelled: 2 }
  return [...trips].sort((a, b) => rank[a.status] - rank[b.status] || b.createdAt.localeCompare(a.createdAt))
}

/** What a crew member did to a trip's stays; App runs it against the store. */
export type StayAction =
  | { kind: 'prefs'; tripId: string; budget: number | null; driving: boolean | null }
  | { kind: 'add'; tripId: string; stays: StayDraft[] }
  | { kind: 'remove'; stayId: string }
  | { kind: 'vote'; stayId: string; vote: boolean }
  | { kind: 'book'; tripId: string; stayId: string | null }

/** What a crew member did about a trip's cars; App runs it against the store. */
export type CarAction =
  | { kind: 'offer'; tripId: string; seats: number; note: string }
  | { kind: 'remove'; carId: string }
  | { kind: 'claim'; carId: string }
  | { kind: 'leave'; carId: string }

/** Fail fast on a car the database would refuse; returns the trimmed note (null when empty). */
export function cleanCar(seats: number, note: string): { seats: number; note: string | null } {
  if (!Number.isInteger(seats) || seats < 1 || seats > MAX_SEATS) throw new Error(`A car offers 1 to ${MAX_SEATS} seats`)
  const clean = plainText(note).trim()
  if ([...clean].length > MAX_CAR_NOTE) throw new Error(`Keep the note to ${MAX_CAR_NOTE} characters`)
  return { seats, note: clean || null }
}

/** Open or on trips where this person has not answered yet; cancelled ones never wait. */
export function awaitingAnswer(trips: readonly Trip[], personId: string): number {
  return trips.filter((t) => t.status !== 'cancelled' && !t.responses[personId]).length
}

/** The crew's trips (cancelled ones don't count) whose dates share a day with the range, ends included. */
export function overlappingTrips(trips: readonly Trip[], range: { start: Day; end: Day }): Trip[] {
  return trips.filter((t) => t.status !== 'cancelled' && t.start <= range.end && t.end >= range.start)
}

/** "9–13 Dec" within one month, "28 Dec – 2 Jan" across, "9 Dec" for one day. */
export function shortRange(start: Day, end: Day): string {
  if (start === end) return formatDayMonth(start)
  const [s, e] = [formatDayMonth(start), formatDayMonth(end)]
  const [sd, sm] = s.split(' ')
  return sm === e.split(' ')[1] ? `${sd}–${e}` : `${s} – ${e}`
}

/** One line for the suggest form: "Overlaps Baqueira, 9–13 Dec." or "Overlaps 2 trips: …". Empty when none. */
export function overlapWarning(trips: readonly Trip[]): string {
  const part = (t: Trip) => `${tripLabel(t)}, ${shortRange(t.start, t.end)}`
  if (!trips.length) return ''
  if (trips.length === 1 && trips[0]) return `Overlaps ${part(trips[0])}.`
  return `Overlaps ${trips.length} trips: ${trips.map(part).join('; ')}.`
}

const NAME_LEADS = ['Powder Panic', 'Fresh Tracks', 'Piste Party', 'Chairlift Chatter', 'Slope Shenanigans', 'Goggle Tan', 'Lift Line Legends', 'Summit Snacks', 'Carve Club', 'Apres Dash', 'Cold Cheeks', 'Edge Case']

/** FNV-1a: small, stable across runs and engines; the name must never change for the same trip. */
function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return h >>> 0
}

/** A playful, stable name for a trip with no title, e.g. "Powder Panic: Baqueira". Display only, never saved. */
export function tripName(trip: Pick<Trip, 'resortId' | 'start' | 'end'>): string {
  const resort = RESORTS.find((r) => r.id === trip.resortId)?.name ?? trip.resortId
  const lead = NAME_LEADS[hash(`${trip.resortId}|${trip.start}|${trip.end}`) % NAME_LEADS.length]
  return `${lead}: ${resort}`
}

/** What a trip is called everywhere: its title, else the generated name. */
export const tripLabel = (trip: Pick<Trip, 'title' | 'resortId' | 'start' | 'end'>): string => trip.title || tripName(trip)
