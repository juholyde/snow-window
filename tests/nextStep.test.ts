import type { Trip } from '../src/lib/trips'
import { describe, expect, it } from 'vitest'
import { type CrewState, nextStep, readyToMarkOn } from '../src/lib/nextStep'

const state = (over: Partial<CrewState> = {}): CrewState => ({
  people: 3,
  marked: 3,
  iMarked: true,
  waiting: 0,
  hasWindow: true,
  trips: [],
  ...over,
})
const kind = (over: Partial<CrewState>) => nextStep(state(over))?.kind ?? null

describe('nextStep', () => {
  it('walks the journey in order', () => {
    expect(kind({ iMarked: false, marked: 0 })).toBe('mark')
    expect(nextStep(state({ iMarked: false }))?.button).toBe('Mark days')
    expect(kind({ marked: 1 })).toBe('nudge')
    expect(kind({ hasWindow: false })).toBe('windows')
    expect(kind({})).toBe('suggest')
  })

  it('asks for my answer first, even with a trip on', () => {
    expect(kind({ waiting: 2, trips: [{ status: 'on' }], iMarked: false })).toBe('answer')
  })

  it('asks a new joiner to mark days even with a trip on', () => {
    expect(kind({ iMarked: false, marked: 1, trips: [{ status: 'on' }] })).toBe('mark')
  })

  it('hides once a trip is on or while an open one is answered', () => {
    expect(kind({ trips: [{ status: 'on' }] })).toBeNull()
    expect(kind({ trips: [{ status: 'open' }] })).toBeNull()
    expect(kind({ trips: [{ status: 'cancelled' }] })).toBe('suggest')
  })

  it('leaves a one-person crew to the invite band', () => {
    expect(kind({ people: 1, marked: 0, iMarked: false })).toBeNull()
  })
})

describe('readyToMarkOn', () => {
  const NOW = Date.parse('2026-12-10T12:00:00Z')
  const trip = (over: Partial<Trip> = {}) =>
    ({ id: 't1', proposerId: 'a', resortId: 'cerler', start: '2027-02-13', end: '2027-02-14', title: 'Cerler 13-14 Feb', status: 'open', createdAt: '2026-12-10T00:00:00Z', responses: {}, ...over }) as Trip
  const ready = (t: Trip, me = 'a') => readyToMarkOn([t], ['a', 'b'], me, NOW)

  it('is ready once everyone answered and someone is going', () => {
    expect(ready(trip({ responses: { a: 'yes', b: 'maybe' } }))?.id).toBe('t1')
    expect(ready(trip({ responses: { a: 'yes' } }))).toBeNull()
    expect(ready(trip({ responses: { a: 'no', b: 'no' } }))).toBeNull()
  })

  it('is ready when an unanswered trip is over 3 days old', () => {
    const old = '2026-12-06T00:00:00Z'
    expect(ready(trip({ createdAt: old, responses: { a: 'yes' } }))?.id).toBe('t1')
    expect(ready(trip({ createdAt: old }))).toBeNull()
  })

  it('shows only to the proposer, only for open trips', () => {
    const t = trip({ responses: { a: 'yes', b: 'yes' } })
    expect(ready(t, 'b')).toBeNull()
    expect(ready({ ...t, status: 'on' })).toBeNull()
    expect(ready({ ...t, status: 'cancelled' })).toBeNull()
  })

  it('becomes the next step with a mark-on button', () => {
    const step = nextStep(state({ trips: [{ status: 'open' }], ready: trip() }))
    expect(step).toMatchObject({ kind: 'markOn', button: 'Mark it on', tripId: 't1', text: 'Answers are in for Cerler 13-14 Feb. Mark it on?' })
  })
})

describe('nextStep with a draft', () => {
  const draft = { start: '2026-12-12', end: '2026-12-13', resortId: 'baqueira', resortName: 'Baqueira', people: 3, marked: 3, snowCm: 18, vibe: null }

  it('the suggest step offers the draft, and plain copy without one', () => {
    expect(nextStep(state({ draft }))).toMatchObject({ kind: 'suggest', button: 'Use this draft', text: expect.stringContaining('18 cm of snow at Baqueira') })
    expect(nextStep(state())?.button).toBe('Suggest a trip')
  })
})
