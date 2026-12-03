import { expect, it } from 'vitest'
import { eachDay } from '../src/lib/dates'
import { monthGrid } from '../src/lib/monthGrid'

it('pads the first week so the 1st sits under its weekday, Monday first', () => {
  // 1 Dec 2026 is a Tuesday: one blank. 1 Feb 2027 is a Monday: none. 1 Aug 2027 is a Sunday: six.
  const cells = (from: string, to: string) => monthGrid(eachDay(from, to))[0]?.cells ?? []
  expect(cells('2026-12-01', '2026-12-31').slice(0, 2)).toEqual([null, '2026-12-01'])
  expect(cells('2027-02-01', '2027-02-28')[0]).toBe('2027-02-01')
  expect(cells('2027-08-01', '2027-08-31').filter((c) => c === null)).toHaveLength(6)
})

it('splits at month boundaries and labels each month', () => {
  const months = monthGrid(eachDay('2026-12-29', '2027-01-02'))
  expect(months.map((m) => [m.id, m.label])).toEqual([
    ['2026-12', 'December 2026'],
    ['2027-01', 'January 2027'],
  ])
  expect(months[0]?.cells.filter(Boolean)).toEqual(['2026-12-29', '2026-12-30', '2026-12-31'])
  // 1 Jan 2027 is a Friday: four blanks.
  expect(months[1]?.cells).toEqual([null, null, null, null, '2027-01-01', '2027-01-02'])
})

it('starts a range that begins mid-month at the right weekday', () => {
  // 15 Dec 2026 is a Tuesday.
  expect(monthGrid(eachDay('2026-12-15', '2026-12-16'))[0]?.cells).toEqual([null, '2026-12-15', '2026-12-16'])
})
