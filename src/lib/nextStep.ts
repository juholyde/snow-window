import { type BestDraft, draftText } from './draft'
import { type Trip, tripLabel } from './trips'

export type StepKind = 'answer' | 'mark' | 'nudge' | 'suggest' | 'windows' | 'markOn'
export type Step = { kind: StepKind; text: string; button: string | null; tripId?: string }

export const STALE_DAYS = 3

/**
 * An open trip of mine that is ready to mark on: someone said Going, and either every member has answered
 * or the trip was suggested over 3 days ago (responses carry no timestamp, so createdAt stands in).
 */
export function readyToMarkOn(trips: readonly Trip[], peopleIds: readonly string[], me: string, now: number): Trip | null {
  const old = (t: Trip) => now - Date.parse(t.createdAt) > STALE_DAYS * 86_400_000
  return (
    trips.find((t) => {
      if (t.status !== 'open' || t.proposerId !== me || !Object.values(t.responses).includes('yes')) return false
      return peopleIds.every((id) => t.responses[id]) || old(t)
    }) ?? null
  )
}

export type CrewState = {
  /** People in the crew; with fewer than two the invite band owns the board. */
  people: number
  /** People who have marked at least one day, and whether I am one of them. */
  marked: number
  iMarked: boolean
  /** Trips waiting on my answer. */
  waiting: number
  /** Whether the crew shares at least one free stretch. */
  hasWindow: boolean
  trips: readonly Pick<Trip, 'status'>[]
  /** An open trip of mine that is ready to mark on (see readyToMarkOn). */
  ready?: Pick<Trip, 'id' | 'title' | 'resortId' | 'start' | 'end'> | null
  /** The top snow window as a trip draft (see bestDraft); the suggest step offers it. */
  draft?: BestDraft | null
}

/** The one thing the crew should do next, or null when nothing needs saying. */
export function nextStep(s: CrewState): Step | null {
  if (s.waiting > 0) {
    const text = s.waiting === 1 ? 'A trip is waiting for your answer.' : `${s.waiting} trips are waiting for your answer.`
    return { kind: 'answer', text, button: 'Answer' }
  }
  if (s.people < 2) return null
  if (s.ready) return { kind: 'markOn', text: `Answers are in for ${tripLabel(s.ready)}. Mark it on?`, button: 'Mark it on', tripId: s.ready.id }
  if (!s.iMarked) return { kind: 'mark', text: 'Mark the days you are free.', button: 'Mark days' }
  if (s.trips.some((t) => t.status === 'on')) return null
  if (s.marked < 2) return { kind: 'nudge', text: 'Waiting for the others to mark their days.', button: 'Copy invite link' }
  if (s.trips.some((t) => t.status === 'open')) return null
  if (s.hasWindow) {
    return s.draft
      ? { kind: 'suggest', text: draftText(s.draft), button: 'Use this draft' }
      : { kind: 'suggest', text: 'You share free days. Suggest a trip.', button: 'Suggest a trip' }
  }
  return { kind: 'windows', text: 'No shared stretch yet. See where days nearly line up.', button: 'Snow windows' }
}
