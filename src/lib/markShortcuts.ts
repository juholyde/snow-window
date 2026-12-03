import type { Day } from './dates'

/** The days of a group that can still change: today and later. */
const open = (group: readonly Day[], today: Day) => group.filter((d) => d >= today)

/** True when the group has open days and I have marked every one of them. */
export function allMarked(mine: readonly Day[], group: readonly Day[], today: Day): boolean {
  const have = new Set(mine)
  const days = open(group, today)
  return days.length > 0 && days.every((d) => have.has(d))
}

/** A shortcut: marks the group's open days unless all are marked already, then clears them. Past days stay as they are. */
export function toggleGroup(mine: readonly Day[], group: readonly Day[], today: Day): Day[] {
  const days = open(group, today)
  if (allMarked(mine, group, today)) {
    const drop = new Set(days)
    return mine.filter((d) => !drop.has(d))
  }
  return [...new Set([...mine, ...days])].sort()
}

/** Clear all: drops every day from today on and keeps the past. */
export const clearOpen = (mine: readonly Day[], today: Day): Day[] => mine.filter((d) => d < today)
