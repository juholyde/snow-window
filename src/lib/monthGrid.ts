import { type Day, formatMonth, weekday } from './dates'

export type Month = {
  /** First day of the month as YYYY-MM, unique per month. */
  id: string
  /** "December 2026". */
  label: string
  /** One entry per grid slot, Monday first: null pads the first week up to the 1st's weekday. */
  cells: (Day | null)[]
}

/** The given days (in order) as month grids, Monday first. A range that starts mid-month starts that month at its first day. */
export function monthGrid(days: readonly Day[]): Month[] {
  const out: Month[] = []
  for (const d of days) {
    const id = d.slice(0, 7)
    let month = out[out.length - 1]
    if (month?.id !== id) {
      month = { id, label: formatMonth(d), cells: Array((weekday(d) + 6) % 7).fill(null) }
      out.push(month)
    }
    month.cells.push(d)
  }
  return out
}
