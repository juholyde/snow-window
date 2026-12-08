import { RESORTS } from '../config/resorts'
import { type Day, formatLong } from './dates'
import type { Person } from './overlap'
import { nights, type Trip, tally, tripLabel } from './trips'

const on = (d: Day) => `${formatLong(d)} ${d.slice(0, 4)}`
const names = (ps: readonly Person[]) => ps.map((p) => `${p.emoji} ${p.name}`).join(', ')

/** A short plain-text summary of a trip, ready to paste into WhatsApp. */
export function tripSummary(trip: Trip, people: readonly Person[], crewName: string, crewUrl: string): string {
  const resort = RESORTS.find((r) => r.id === trip.resortId)?.name ?? trip.resortId
  const n = nights(trip)
  const t = tally(trip, people)
  const when = n === 0 ? on(trip.start) : `${on(trip.start)} to ${on(trip.end)} (${n} ${n === 1 ? 'night' : 'nights'})`
  const lines = [`🏂 ${tripLabel(trip)} is on!`, trip.title ? `${resort}, ${when}` : when]
  lines.push(`Going: ${t.yes.length ? names(t.yes) : 'nobody yet'}`)
  if (t.maybe.length) lines.push(`Maybe: ${names(t.maybe)}`)
  const stay = trip.stays.find((s) => s.id === trip.bookedStay)
  if (stay) lines.push(`Stay: ${stay.name}${stay.url ? ` ${stay.url}` : ''}`)
  lines.push(`Board for ${crewName}: ${crewUrl}`)
  return lines.join('\n')
}

/** A one-line invite to send with the crew link. */
export function inviteMessage(crewName: string, crewUrl: string): string {
  return `⛷️ Join ${crewName} on Snow Window: add the days you can ski and we'll find the dates that work.\n${crewUrl}`
}

/** A nudge for the people who have not answered a trip, to paste into the crew chat. */
export function nudgeMessage(trip: Trip, waiting: readonly Person[], crewUrl: string): string {
  const when = trip.start === trip.end ? formatLong(trip.start) : `${formatLong(trip.start)} – ${formatLong(trip.end)}`
  return `${names(waiting)}: can you answer the ${tripLabel(trip)} trip (${when})? Going / Maybe / Can't here: ${crewUrl}`
}

/** A nudge for the people who have not marked any days yet, to paste into the crew chat. */
export function markNudgeMessage(unmarked: readonly Person[], crewUrl: string): string {
  return `${names(unmarked)}: can you mark the days you can ski? We'll find the dates that work: ${crewUrl}`
}
