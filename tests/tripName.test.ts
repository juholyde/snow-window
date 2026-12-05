import { describe, expect, it } from 'vitest'
import { tripLabel, tripName } from '../src/lib/trips'
import { type DayWeather, vibeLine } from '../src/lib/weather'

const base = { resortId: 'cerler', start: '2027-01-30', end: '2027-02-01' } as const

describe('tripName', () => {
  it('is stable for the same resort and dates, and names the resort', () => {
    expect(tripName(base)).toBe(tripName({ ...base }))
    expect(tripName(base)).toMatch(/^[A-Za-z ]+: Cerler$/)
  })
  it('varies with the dates across a spread of trips', () => {
    const names = new Set(Array.from({ length: 20 }, (_, i) => tripName({ ...base, start: `2027-02-${String(i + 1).padStart(2, '0')}` })))
    expect(names.size).toBeGreaterThan(5)
  })
  it('tripLabel keeps a real title and falls back to the name', () => {
    expect(tripLabel({ ...base, title: 'Easter run' })).toBe('Easter run')
    expect(tripLabel({ ...base, title: null })).toBe(tripName(base))
  })
})

const day = (kind: DayWeather['kind'], over: Partial<DayWeather> = {}): DayWeather => ({ day: '2027-02-01', kind, tMax: 2, tMin: -6, snowCm: 0, ...over })

describe('vibeLine', () => {
  it('says nothing without forecast days', () => expect(vibeLine([])).toBeNull())
  it('maps each case', () => {
    expect(vibeLine([day('storm')])).toMatch(/Storm/)
    expect(vibeLine([day('snow', { snowCm: 12 })])).toMatch(/Fresh snow/)
    expect(vibeLine([day('snow', { snowCm: 4 })])).toMatch(/dusting/)
    expect(vibeLine([day('sun', { tMax: 11 })])).toMatch(/slushy/)
    expect(vibeLine([day('rain', { tMax: 4 })])).toMatch(/Wet/)
    expect(vibeLine([day('sun')])).toMatch(/Bluebird/)
    expect(vibeLine([day('cloud')])).toMatch(/Grey/)
  })
  it('says windy on gusts of 60 or sustained 40 km/h, below storm and above snow', () => {
    expect(vibeLine([day('sun', { gustKmh: 60 })])).toMatch(/Windy/)
    expect(vibeLine([day('sun', { windKmh: 40 })])).toMatch(/Windy/)
    expect(vibeLine([day('sun', { gustKmh: 59, windKmh: 39 })])).toMatch(/Bluebird/)
    expect(vibeLine([day('sun')])).toMatch(/Bluebird/)
    expect(vibeLine([day('snow', { snowCm: 12, gustKmh: 80 })])).toMatch(/Windy/)
    expect(vibeLine([day('storm', { gustKmh: 80 })])).toMatch(/Storm/)
  })
})
