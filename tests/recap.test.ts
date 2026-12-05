import { expect, it } from 'vitest'
import { recapStats, seasonRecap } from '../src/lib/recap'
import type { Person } from '../src/lib/overlap'
import type { Trip } from '../src/lib/trips'

const people = ['ann', 'ben', 'cat'].map((id) => ({ id, name: id, emoji: '🏂', days: [] })) as unknown as Person[]
const trip = (o: Partial<Trip>): Trip => ({
  id: 't', proposerId: 'ann', resortId: 'baqueira', start: '2026-12-05', end: '2026-12-06', title: null, note: null, status: 'on', createdAt: '0',
  responses: {}, stayBudget: null, driving: null, stays: [], bookedStay: null, cars: [], checklist: [], albumUrl: null, log: [], ...o,
})
const car = (riders: string[]) => ({ id: 'c', driverId: 'ann', seats: 3, note: null, riders })
const TODAY = '2026-12-20'

const crew = [
  trip({ id: 'a', start: '2026-12-05', end: '2026-12-06', title: 'Opening', responses: { ann: 'yes', ben: 'yes', cat: 'no' }, cars: [car(['ben'])], log: [{ userId: 'ann', stars: 4, line: null }] }),
  trip({ id: 'b', start: '2026-12-12', end: '2026-12-14', title: 'Long one', resortId: 'cerler', responses: { ann: 'yes', cat: 'yes', ghost: 'yes' }, cars: [car(['ann', 'cat'])], log: [{ userId: 'ann', stars: 5, line: null }, { userId: 'ben', stars: 4, line: null }] }),
  trip({ id: 'c', start: '2026-12-15', end: '2026-12-15', responses: { ben: 'yes' } }),
  trip({ id: 'd', start: '2026-12-27', end: '2026-12-28', responses: { ben: 'yes' }, cars: [car(['ben'])] }),
  trip({ id: 'e', start: '2026-12-01', end: '2026-12-02', status: 'open', responses: { ben: 'yes' } }),
  trip({ id: 'f', start: '2026-12-03', end: '2026-12-04', status: 'cancelled', responses: { ben: 'yes' } }),
]

it('counts only ended on trips', () => {
  const r = seasonRecap(crew, people, TODAY)
  expect(r.trips).toBe(3)
  expect(r.daysOnSnow).toBe(2 + 3 + 1)
  expect(r.skiers).toBe(3) // ghost is not in the crew
  expect(r.seatsShared).toBe(3) // future trip d's rider is not counted
  expect(r.bestTrip).toEqual({ label: 'Long one', stars: 4.5 })
  expect(r.topResort).toEqual({ name: 'Baqueira-Beret', trips: 2 })
  expect(r.season).toBe('2026/27')
})

it('names a favourite resort only when one leads with at least 2 trips', () => {
  const at = (...ids: string[]) => ids.map((resortId, i) => trip({ id: `x${i}`, resortId }))
  expect(seasonRecap(at('cerler'), people, TODAY).topResort).toBeNull()
  expect(seasonRecap(at('cerler', 'baqueira'), people, TODAY).topResort).toBeNull()
  expect(seasonRecap(at('cerler', 'cerler', 'baqueira', 'baqueira'), people, TODAY).topResort).toBeNull()
  expect(seasonRecap(at('cerler', 'cerler', 'baqueira'), people, TODAY).topResort?.trips).toBe(2)
})

it('is empty before any trip has ended, and omits stats it has no data for', () => {
  const r = seasonRecap(crew, people, '2026-12-05')
  expect(r.trips).toBe(0)
  const bare = seasonRecap([crew[2] as Trip], people, TODAY)
  expect(recapStats(bare).map((s) => s.label)).toEqual(['trip taken', 'day on snow', 'skier went'])
  expect(recapStats(seasonRecap(crew, people, TODAY)).length).toBe(6)
})
