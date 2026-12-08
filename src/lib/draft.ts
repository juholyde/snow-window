import { type Day, formatLong } from './dates'
import { bestWindows } from './overlap'
import { type Range, span } from './selection'
import { MAX_TRIP_DAYS } from './trips'
import { type DayWeather, type Forecasts, vibeLine } from './weather'

export type BestDraft = Range & {
  resortId: string
  resortName: string
  /** People free on every day, out of `marked` who marked days. */
  people: number
  marked: number
  /** Forecast snow over the dates at that resort; null when no forecast covers them. */
  snowCm: number | null
  vibe: string | null
}

const forecastDays = (forecasts: Forecasts | null, resortId: string, r: Range): DayWeather[] =>
  Object.values(forecasts?.[resortId] ?? {}).filter((d) => d.day >= r.start && d.day <= r.end)

/**
 * The top snow window as a trip draft: its dates (from today on, at most one trip long) and the crew resort
 * with the most forecast snow there, else the crew's first resort. Null when nobody shares a free stretch.
 */
export function bestDraft(
  season: { start: Day; end: Day },
  counts: Map<Day, number>,
  marked: number,
  resorts: readonly { id: string; name: string }[],
  forecasts: Forecasts | null,
  today: Day,
): BestDraft | null {
  const first = resorts[0]
  if (!first) return null
  const { windows } = bestWindows(season, counts, marked, Number.POSITIVE_INFINITY)
  const w = windows.find((x) => x.end >= today)
  if (!w) return null
  const range = span(w.start < today ? today : w.start, w.end, MAX_TRIP_DAYS)
  let best = { resort: first, days: forecastDays(forecasts, first.id, range) }
  const snow = (days: readonly DayWeather[]) => days.reduce((sum, d) => sum + d.snowCm, 0)
  for (const resort of resorts.slice(1)) {
    const days = forecastDays(forecasts, resort.id, range)
    if (snow(days) > snow(best.days)) best = { resort, days }
  }
  return {
    ...range,
    resortId: best.resort.id,
    resortName: best.resort.name,
    people: w.people,
    marked,
    snowCm: best.days.length ? snow(best.days) : null,
    vibe: vibeLine(best.days),
  }
}

const dates = (d: Range) => (d.start === d.end ? formatLong(d.start) : `${formatLong(d.start)} – ${formatLong(d.end)}`)
/** Counts only people who marked days, like the Windows header: "everyone" would include those who haven't. */
const who = (d: BestDraft) => (d.people >= d.marked ? `All ${d.marked} of us are free` : `${d.people} of ${d.marked} of us are free`)

/** The draft in one friendly sentence: the strip's text on the board. */
export function draftText(d: BestDraft): string {
  const snow = d.snowCm ? `, ${d.snowCm} cm of snow at ${d.resortName}` : `, ${d.resortName}`
  return `${who(d)} ${dates(d)}${snow}. Suggest it?`
}

/** The draft as a line to paste into WhatsApp. */
export function draftMessage(d: BestDraft, crewUrl: string): string {
  const snow = d.snowCm ? ` with ${d.snowCm} cm of fresh snow forecast at ${d.resortName}` : ` for ${d.resortName}`
  return `🏂 ${who(d)} ${dates(d)}${snow}. Shall we make it a trip? ${crewUrl}`
}
