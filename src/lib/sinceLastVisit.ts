import type { Person } from './overlap'
import type { Trip, TripStatus } from './trips'

/** What this device saw of a crew last: day counts per person and the status of each trip. Small on purpose. */
export type Snapshot = { days: Record<string, number>; trips: Record<string, TripStatus> }

export const snapshotKey = (crewId: string) => `snow-window:seen:${crewId}`

export function takeSnapshot(people: readonly Person[], trips: readonly Trip[]): Snapshot {
  return {
    days: Object.fromEntries(people.map((p) => [p.id, p.days.length])),
    trips: Object.fromEntries(trips.map((t) => [t.id, t.status])),
  }
}

export function loadSnapshot(storage: Pick<Storage, 'getItem'>, crewId: string): Snapshot | null {
  try {
    const raw = JSON.parse(storage.getItem(snapshotKey(crewId)) ?? 'null')
    return raw && typeof raw.days === 'object' && typeof raw.trips === 'object' ? raw : null
  } catch {
    return null
  }
}

export function saveSnapshot(storage: Pick<Storage, 'setItem'>, crewId: string, snap: Snapshot) {
  try {
    storage.setItem(snapshotKey(crewId), JSON.stringify(snap))
  } catch {
    // Storage full or blocked: the line is a nicety, never an error.
  }
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** The "Since your last visit" line, or '' on a first visit (no `prev`) or when nothing changed. My own changes are ignored. */
export function sinceLastVisit(prev: Snapshot | null, people: readonly Person[], trips: readonly Trip[], me: string): string {
  if (!prev) return ''
  const marked = people.filter((p) => p.id !== me && p.days.length > 0 && (prev.days[p.id] ?? 0) !== p.days.length)
  const theirs = trips.filter((t) => t.proposerId !== me)
  const added = theirs.filter((t) => !(t.id in prev.trips) && t.status !== 'cancelled').length
  const on = theirs.filter((t) => t.id in prev.trips && prev.trips[t.id] !== 'on' && t.status === 'on').length
  const off = theirs.filter((t) => t.id in prev.trips && prev.trips[t.id] !== 'cancelled' && t.status === 'cancelled').length

  const parts: string[] = []
  if (marked.length) {
    const who = marked.length <= 2 ? marked.map((p) => p.name).join(' and ') : `${marked.length} people`
    parts.push(`${who} marked days`)
  }
  if (added) parts.push(plural(added, 'new trip', 'new trips'))
  if (on) parts.push(on === 1 ? '1 trip is on' : `${on} trips are on`)
  if (off) parts.push(plural(off, 'trip', 'trips') + ' cancelled')
  return parts.length ? `Since your last visit: ${parts.join(', ')}` : ''
}
