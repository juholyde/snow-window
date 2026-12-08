import { expect, it } from 'vitest'
import type { Person } from '../src/lib/overlap'
import { sinceLastVisit, takeSnapshot } from '../src/lib/sinceLastVisit'
import type { Trip } from '../src/lib/trips'

const person = (id: string, n: number): Person => ({ id, name: id.toUpperCase(), emoji: '🏂', homeCity: null, days: Array.from({ length: n }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`) })
const trip = (o: Partial<Trip>): Trip => ({
  id: 't1', proposerId: 'ben', resortId: 'baqueira', start: '2026-12-05', end: '2026-12-06', title: null, note: null, status: 'open', createdAt: '0',
  responses: {}, stayBudget: null, driving: null, stays: [], bookedStay: null, cars: [], checklist: [], albumUrl: null, log: [], ...o,
})

const before = takeSnapshot([person('me', 1), person('ben', 0), person('cy', 2)], [trip({})])

it('says nothing on a first visit or when nothing changed', () => {
  expect(sinceLastVisit(null, [person('ben', 3)], [trip({})], 'me')).toBe('')
  expect(sinceLastVisit(before, [person('me', 1), person('ben', 0), person('cy', 2)], [trip({})], 'me')).toBe('')
})

it('ignores my own days and trips', () => {
  expect(sinceLastVisit(before, [person('me', 5), person('ben', 0), person('cy', 2)], [trip({}), trip({ id: 't2', proposerId: 'me' })], 'me')).toBe('')
})

it('names one or two people who changed days, counts more', () => {
  const now = (n: number) => ['ben', 'cy', 'dan'].slice(0, n).map((id) => person(id, 7)).concat(person('me', 1))
  expect(sinceLastVisit(before, now(1), [trip({})], 'me')).toBe('Since your last visit: BEN marked days')
  expect(sinceLastVisit(before, now(2), [trip({})], 'me')).toBe('Since your last visit: BEN and CY marked days')
  expect(sinceLastVisit(before, now(3), [trip({})], 'me')).toBe('Since your last visit: 3 people marked days')
})

it('counts new, confirmed and cancelled trips', () => {
  const line = sinceLastVisit(before, [person('me', 1)], [trip({ status: 'on' }), trip({ id: 't2' }), trip({ id: 't3' }), trip({ id: 't4', status: 'cancelled' })], 'me')
  expect(line).toBe('Since your last visit: 2 new trips, 1 trip is on')
  expect(sinceLastVisit(before, [person('me', 1)], [trip({ status: 'cancelled' })], 'me')).toBe('Since your last visit: 1 trip cancelled')
})
