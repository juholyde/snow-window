import { expect, it } from 'vitest'
import { allMarked, clearOpen, toggleGroup } from '../src/lib/markShortcuts'

const today = '2026-12-10'
const group = ['2026-12-05', '2026-12-12', '2026-12-13']

it('marks the open days of a group when any is unmarked, leaving the past alone', () => {
  expect(toggleGroup(['2026-12-20', '2026-12-12'], group, today)).toEqual(['2026-12-12', '2026-12-13', '2026-12-20'])
  expect(allMarked(['2026-12-12'], group, today)).toBe(false)
})

it('clears the open days once all are marked, keeping marked past days and other days', () => {
  const mine = ['2026-12-05', '2026-12-12', '2026-12-13', '2026-12-20']
  expect(allMarked(mine, group, today)).toBe(true)
  expect(toggleGroup(mine, group, today)).toEqual(['2026-12-05', '2026-12-20'])
})

it('a group with only past days is never all marked and changes nothing', () => {
  expect(allMarked(['2026-12-05'], ['2026-12-05'], today)).toBe(false)
  expect(toggleGroup(['2026-12-05'], ['2026-12-05', '2026-12-06'], today)).toEqual(['2026-12-05'])
})

it('Clear all drops today and later, and keeps the past', () => {
  expect(clearOpen(['2026-12-09', '2026-12-10', '2027-01-02'], today)).toEqual(['2026-12-09'])
})
