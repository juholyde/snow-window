import { addDays, type Day, daysBetween, formatDayMonth } from './dates'
import type { Trip } from './trips'
import type { DayWeather } from './weather'

/** Snowfall at or above this many cm counts as a powder day. */
export const POWDER_CM = 5

/** The on trip that is running or comes soonest; null when none is still ahead. */
export function nextOnTrip<T extends Pick<Trip, 'status' | 'start' | 'end'>>(trips: readonly T[], today: Day): T | null {
  let best: T | null = null
  for (const t of trips) {
    if (t.status !== 'on' || t.end < today) continue
    if (!best || t.start < best.start) best = t
  }
  return best
}

/** "Today!", "Tomorrow", "In N days" or "On now (day X of Y)"; null once the trip is over. */
export function countdownText(trip: Pick<Trip, 'start' | 'end'>, today: Day): string | null {
  if (trip.end < today) return null
  if (trip.start === today && trip.end === today) return 'Today!'
  if (trip.start <= today) return `On now (day ${daysBetween(trip.start, today) + 1} of ${daysBetween(trip.start, trip.end) + 1})`
  const n = daysBetween(today, trip.start)
  if (n === 1) return 'Tomorrow'
  return `In ${n} days`
}

export type PowderDay = { day: Day; label: string; cm: number; fresh: boolean }

/** Snowfall per trip day (today onwards) that the forecast covers; empty when it covers none. */
export function powderDays(
  trip: Pick<Trip, 'start' | 'end'>,
  forecast: Record<Day, DayWeather> | null,
  today: Day,
): PowderDay[] {
  if (!forecast) return []
  const out: PowderDay[] = []
  for (let d = trip.start < today ? today : trip.start; d <= trip.end; d = addDays(d, 1)) {
    const w = forecast[d]
    if (w) out.push({ day: d, label: formatDayMonth(d), cm: w.snowCm, fresh: w.snowCm >= POWDER_CM })
  }
  return out
}

/**
 * The resort the board's forecast row shows: the next on trip's resort while one is ahead,
 * unless I picked another resort since that trip became the next one (overrideFor holds its id).
 */
export function boardResort(
  picked: string,
  next: Pick<Trip, 'id' | 'resortId'> | null,
  overrideFor: string | null,
  allowed: readonly string[],
): string {
  if (!next || overrideFor === next.id || !allowed.includes(next.resortId)) return picked
  return next.resortId
}

/** True when some forecast trip day has snow; 0 cm chips alone add nothing. */
export const anySnow = (days: readonly PowderDay[]) => days.some((d) => d.cm > 0)

/** The board's countdown turns into the trip companion this many days before the trip starts. */
export const COMPANION_DAYS = 16

/** True from 16 days before the trip starts until it ends. */
export const companionActive = (trip: Pick<Trip, 'start' | 'end'>, today: Day) =>
  trip.end >= today && daysBetween(today, trip.start) <= COMPANION_DAYS

/** "12 cm forecast" over the trip days the forecast covers, "No snow forecast yet" when none has snow, null when it covers none. */
export function snowSummary(days: readonly PowderDay[]): string | null {
  if (!days.length) return null
  return anySnow(days) ? `${days.reduce((sum, d) => sum + d.cm, 0)} cm forecast` : 'No snow forecast yet'
}

/** My seat for the trip: driving, riding or none; null when there are no cars and I'm not going. */
export function carSummary(trip: Pick<Trip, 'cars' | 'responses'>, me: string, people: readonly { id: string; name: string }[]): string | null {
  const mine = trip.cars.find((c) => c.driverId === me)
  if (mine) {
    const free = mine.seats - mine.riders.length
    return `Driving, ${free} ${free === 1 ? 'seat' : 'seats'} free`
  }
  const ride = trip.cars.find((c) => c.riders.includes(me))
  if (ride) {
    const driver = people.find((p) => p.id === ride.driverId)?.name
    return driver ? `In ${driver}'s car` : 'In a car'
  }
  return trip.cars.length || trip.responses[me] === 'yes' ? 'No seat yet' : null
}
