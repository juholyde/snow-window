import { describe, expect, it } from 'vitest'
import { resortMemories } from '../src/lib/resortMemory'
import type { Trip, Verdict } from '../src/lib/trips'

const trip = (over: Partial<Trip>): Trip => ({
  id: 't', proposerId: 'a', resortId: 'formigal', start: '2026-01-10', end: '2026-01-12', title: null, note: null,
  status: 'on', createdAt: '', responses: {}, stayBudget: null, driving: null, stays: [], bookedStay: null,
  cars: [], checklist: [], albumUrl: null, log: [], ...over,
})
const v = (stars: number, line: string | null = null): Verdict => ({ userId: `u${stars}${line}`, stars, line })

describe('resortMemories', () => {
  const today = '2026-03-01'

  it('averages stars across the ended rated trips at a resort and keeps the latest line', () => {
    const m = resortMemories([
      trip({ id: 'old', end: '2026-01-12', log: [v(5, 'Bluebird'), v(4)] }),
      trip({ id: 'new', end: '2026-02-20', log: [v(4, 'Icy morning')] }),
    ], today)
    expect(m.formigal).toEqual({ stars: 4.3, trips: 2, line: 'Icy morning' })
  })

  it('ignores future, cancelled, open and unrated trips, and omits resorts left with nothing', () => {
    const m = resortMemories([
      trip({ id: 'future', end: '2026-04-01', log: [v(5, 'x')] }),
      trip({ id: 'cancelled', status: 'cancelled', log: [v(1, 'x')] }),
      trip({ id: 'open', status: 'open', log: [v(1, 'x')] }),
      trip({ id: 'unrated', resortId: 'baqueira', log: [] }),
    ], today)
    expect(m).toEqual({})
  })

  it('has a null line when nobody wrote one', () => {
    expect(resortMemories([trip({ log: [v(3), v(4, '  ')] })], today).formigal?.line).toBeNull()
  })
})
