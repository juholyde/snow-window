import type { Day } from './dates'
import { type Trip, isOver } from './trips'

/** What the crew remembers of a resort: average stars over its rated, ended trips, and the latest line. */
export type ResortMemory = { stars: number; trips: number; line: string | null }

/** Past verdicts per resort id. Only ended on trips with at least one verdict count; other resorts are absent. */
export function resortMemories(trips: readonly Trip[], today: Day): Record<string, ResortMemory> {
  const rated = trips
    .filter((t) => isOver(t, today) && t.log.length > 0)
    .sort((a, b) => a.end.localeCompare(b.end))
  const byResort: Record<string, Trip[]> = {}
  for (const t of rated) byResort[t.resortId] = [...(byResort[t.resortId] ?? []), t]

  const out: Record<string, ResortMemory> = {}
  for (const [id, list] of Object.entries(byResort)) {
    const stars = list.flatMap((t) => t.log.map((v) => v.stars))
    const lines = list.flatMap((t) => t.log.map((v) => v.line?.trim() ?? '')).filter(Boolean)
    out[id] = {
      stars: Math.round((stars.reduce((a, b) => a + b, 0) / stars.length) * 10) / 10,
      trips: list.length,
      line: lines.at(-1) ?? null,
    }
  }
  return out
}
