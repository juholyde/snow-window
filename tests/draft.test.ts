import { describe, expect, it } from 'vitest'
import { bestDraft, draftMessage, draftText } from '../src/lib/draft'
import { countByDay, type Person } from '../src/lib/overlap'
import type { DayWeather, Forecasts } from '../src/lib/weather'

const SEASON = { start: '2026-12-01', end: '2027-04-30' }
const person = (id: string, days: string[]): Person => ({ id, name: id, emoji: '🏂', days, homeCity: null })
const ann = person('ann', ['2026-12-12', '2026-12-13', '2026-12-20'])
const ben = person('ben', ['2026-12-12', '2026-12-13'])
const resorts = [
  { id: 'baqueira', name: 'Baqueira' },
  { id: 'masella', name: 'Masella' },
]
const snowy = (day: string, snowCm: number): DayWeather => ({ day, kind: 'snow', tMax: -2, tMin: -8, snowCm })
const forecast = (cm: number): Forecasts[string] => ({
  '2026-12-12': snowy('2026-12-12', cm),
  '2026-12-13': snowy('2026-12-13', 0),
})
const draft = (people: Person[], forecasts: Forecasts | null = null, today = '2026-12-08') =>
  bestDraft(SEASON, countByDay(people), people.filter((p) => p.days.length).length, resorts, forecasts, today)

describe('bestDraft', () => {
  it('takes the top window and the resort with the most forecast snow', () => {
    const d = draft([ann, ben], { baqueira: forecast(2), masella: forecast(18) })
    if (!d) throw new Error('expected a draft')
    expect(d).toMatchObject({ start: '2026-12-12', end: '2026-12-13', resortId: 'masella', resortName: 'Masella', snowCm: 18, people: 2, marked: 2 })
    expect(draftText(d)).toBe('All 2 of us are free Sat 12 Dec – Sun 13 Dec, 18 cm of snow at Masella. Suggest it?')
    expect(draftMessage(d, 'https://x/#c')).toBe(
      "🏂 All 2 of us are free Sat 12 Dec – Sun 13 Dec with 18 cm of fresh snow forecast at Masella. Shall we make it a trip? https://x/#c",
    )
  })

  it("falls back to the crew's first resort when no forecast covers the dates", () => {
    expect(draft([ann, ben])).toMatchObject({ resortId: 'baqueira', snowCm: null, vibe: null })
    expect(draft([ann, ben], { masella: { '2027-01-01': snowy('2027-01-01', 30) } })).toMatchObject({ resortId: 'baqueira', snowCm: null })
  })

  it('offers no draft when nobody overlaps', () => {
    expect(draft([person('ann', ['2026-12-12']), person('ben', ['2026-12-20'])])).toBeNull()
    expect(draft([person('ann', []), person('ben', [])])).toBeNull()
  })

  it('skips windows already over and starts the current one today', () => {
    expect(draft([ann, ben], null, '2026-12-14')).toBeNull()
    expect(draft([ann, ben], null, '2026-12-13')).toMatchObject({ start: '2026-12-13', end: '2026-12-13' })
  })
})
