import { expect, it } from 'vitest'
import { memberBadge, memberBadges } from '../src/lib/badges'
import type { Trip } from '../src/lib/trips'

const trip = (o: Partial<Trip>): Trip => ({
  id: 't', proposerId: 'zed', resortId: 'baqueira', start: '2026-12-05', end: '2026-12-06', title: null, note: null, status: 'on', createdAt: '0',
  responses: {}, stayBudget: null, driving: null, stays: [], bookedStay: null, cars: [], checklist: [], albumUrl: null, log: [], ...o,
})
const car = (driverId: string, riders: string[]) => ({ id: 'c', driverId, seats: 3, note: null, riders })
const TODAY = '2026-12-20'
const id = (userId: string, trips: Trip[]) => memberBadge(userId, trips, TODAY)?.id ?? null

it('organiser: proposing a trip that ended on', () => {
  expect(id('ann', [trip({ proposerId: 'ann' })])).toBe('organiser')
})

it('driver: a car with riders on an ended trip; an empty car does not count', () => {
  expect(id('ben', [trip({ cars: [car('ben', ['cat'])] })])).toBe('driver')
  expect(id('ben', [trip({ cars: [car('ben', [])] })])).toBeNull()
})

it('regular at 3 trips went, first trip at 1 or 2, nothing at 0', () => {
  const went = (n: number) => Array.from({ length: n }, (_, i) => trip({ id: `t${i}`, responses: { cat: 'yes' } }))
  expect(id('cat', went(3))).toBe('regular')
  expect(id('cat', went(2))).toBe('first')
  expect(id('cat', went(1))).toBe('first')
  expect(id('cat', [])).toBeNull()
  expect(id('cat', [trip({ responses: { cat: 'maybe' } }), trip({ responses: { cat: 'no' } })])).toBeNull()
})

it('priority: organiser over driver over regular over first', () => {
  const three = [1, 2, 3].map((i) => trip({ id: `t${i}`, responses: { ann: 'yes' }, cars: [car('ann', ['cat'])] }))
  expect(id('ann', three)).toBe('driver')
  expect(id('ann', [...three, trip({ id: 'p', proposerId: 'ann' })])).toBe('organiser')
  expect(id('ann', three.map((t) => ({ ...t, cars: [] })))).toBe('regular')
})

it('only ended on trips count: future, open and cancelled give nothing', () => {
  const mine = { proposerId: 'ann', responses: { ann: 'yes' as const }, cars: [car('ann', ['cat'])] }
  expect(id('ann', [trip({ ...mine, start: '2026-12-27', end: '2026-12-28' })])).toBeNull()
  expect(id('ann', [trip({ ...mine, status: 'open' })])).toBeNull()
  expect(id('ann', [trip({ ...mine, status: 'cancelled' })])).toBeNull()
  expect(id('ann', [trip({ ...mine, end: TODAY })])).toBeNull() // ends today: not over yet
})

it('memberBadges lists only members who have one', () => {
  const r = memberBadges(['ann', 'ben'], [trip({ proposerId: 'ann' })], TODAY)
  expect(Object.keys(r)).toEqual(['ann'])
})
