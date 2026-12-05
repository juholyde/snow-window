// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { drawRecapCard, drawTripCard } from '../src/lib/shareCard'
import type { Trip } from '../src/lib/trips'

it('draws nothing, and does not throw, when the browser has no 2D canvas context', async () => {
  const trip: Trip = {
    id: 't', proposerId: 'a', resortId: 'cerler', start: '2027-01-02', end: '2027-01-05', title: null, note: null,
    status: 'on', createdAt: '0', responses: {}, stayBudget: null, driving: null, stays: [], bookedStay: null, cars: [], checklist: [], albumUrl: null, log: [],
  }
  HTMLCanvasElement.prototype.getContext = () => null
  await expect(drawTripCard(trip, [], '/')).resolves.toBeNull()
})

it('draws the season recap stats onto the card', async () => {
  const drawn: string[] = []
  const ctx = new Proxy({ measureText: () => ({ width: 10 }), fillText: (t: string) => drawn.push(t) } as Record<string, unknown>, {
    get: (o, k: string) => o[k] ?? (() => {}),
    set: () => true,
  })
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never
  // The wordmark fails to load, as with no network: the card falls back to text.
  vi.stubGlobal('Image', class { onerror: (() => void) | null = null; set src(_: string) { queueMicrotask(() => this.onerror?.()) } })
  const recap = { trips: 3, daysOnSnow: 7, skiers: 4, seatsShared: 2, bestTrip: { label: 'Powder run', stars: 4.5 }, topResort: { name: 'Baqueira-Beret', trips: 2 }, season: '2026/27' }
  const canvas = await drawRecapCard(recap, 'Pyrenees gang', '/')
  expect(canvas).not.toBeNull()
  expect(drawn).toEqual(expect.arrayContaining(['SEASON RECAP 2026/27', 'Pyrenees gang', '3', '7', '4', '2', 'Baqueira-Beret', '4.5★']))
})
