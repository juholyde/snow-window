import { RESORTS } from '../config/resorts'
import type { Day } from './dates'
import type { Person } from './overlap'
import { averageStars, isOver, nights, type Trip, tripLabel } from './trips'

export type Recap = {
  /** Ended trips that were on. */
  trips: number
  /** Sum of each trip's days, first to last inclusive. */
  daysOnSnow: number
  /** Distinct people who answered Going on at least one ended trip. */
  skiers: number
  /** Riders who took a seat in a crew car. */
  seatsShared: number
  /** Highest average stars among rated trips (first wins a tie), else null. */
  bestTrip: { label: string; stars: number } | null
  /** Resort with at least 2 ended trips and strictly more than any other, else null. */
  topResort: { name: string; trips: number } | null
  /** e.g. 2026/27, from the latest ended trip. */
  season: string
}

/** Season stats from ended "on" trips only; nothing is guessed (no snowfall is stored, so no powder day). */
export function seasonRecap(trips: readonly Trip[], people: readonly Person[], today: Day): Recap {
  const ended = trips.filter((t) => isOver(t, today))
  const known = new Set(people.map((p) => p.id))
  const skiers = new Set<string>()
  const byResort = new Map<string, number>()
  let best: Recap['bestTrip'] = null
  let seats = 0
  let days = 0
  for (const t of ended) {
    days += nights(t) + 1
    for (const [id, a] of Object.entries(t.responses)) if (a === 'yes' && known.has(id)) skiers.add(id)
    for (const c of t.cars) seats += c.riders.length
    byResort.set(t.resortId, (byResort.get(t.resortId) ?? 0) + 1)
    const stars = averageStars(t.log)
    if (stars !== null && (!best || stars > best.stars)) best = { label: tripLabel(t), stars }
  }
  let top: Recap['topResort'] = null
  const counts = [...byResort].sort((a, b) => b[1] - a[1])
  const lead = counts[0]
  if (lead && lead[1] >= 2 && lead[1] > (counts[1]?.[1] ?? 0)) top = { name: RESORTS.find((r) => r.id === lead[0])?.name ?? lead[0], trips: lead[1] }
  const last = ended.map((t) => t.end).sort().at(-1) ?? ''
  const y = Number(last.slice(0, 4))
  const m = Number(last.slice(5, 7))
  const from = m >= 7 ? y : y - 1
  return { trips: ended.length, daysOnSnow: days, skiers: skiers.size, seatsShared: seats, bestTrip: best, topResort: top, season: last ? `${from}/${String(from + 1).slice(2)}` : '' }
}

export type RecapStat = { value: string; label: string }

/** The stat tiles the card shows: always trips, days and skiers; the rest only when there is data. */
export function recapStats(r: Recap): RecapStat[] {
  const s: RecapStat[] = [
    { value: String(r.trips), label: r.trips === 1 ? 'trip taken' : 'trips taken' },
    { value: String(r.daysOnSnow), label: r.daysOnSnow === 1 ? 'day on snow' : 'days on snow' },
    { value: String(r.skiers), label: r.skiers === 1 ? 'skier went' : 'skiers went' },
  ]
  if (r.seatsShared) s.push({ value: String(r.seatsShared), label: r.seatsShared === 1 ? 'seat shared in cars' : 'seats shared in cars' })
  if (r.topResort) s.push({ value: r.topResort.name, label: `favourite resort (${r.topResort.trips} ${r.topResort.trips === 1 ? 'trip' : 'trips'})` })
  if (r.bestTrip) s.push({ value: `${r.bestTrip.stars}★`, label: `best trip: ${r.bestTrip.label}` })
  return s
}
