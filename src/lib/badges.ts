import type { IconName } from '../components/AppIcon.vue'
import type { Day } from './dates'
import { isOver, type Trip } from './trips'

/** One small thank-you per member, from ended on trips only. Never a rank, a count or a gap. */
export type Badge = { id: 'organiser' | 'driver' | 'regular' | 'first'; icon: IconName; label: string; text: string }

const BADGES: Record<Badge['id'], Badge> = {
  organiser: { id: 'organiser', icon: 'flag', label: 'Organiser', text: 'Organiser: suggested a trip that happened' },
  driver: { id: 'driver', icon: 'car', label: 'Driver', text: 'Driver: took the crew in their car' },
  regular: { id: 'regular', icon: 'mountain', label: 'Regular', text: 'Regular: went on 3 or more trips' },
  first: { id: 'first', icon: 'snow', label: 'First trip', text: 'First trip done' },
}

/** Fixed priority: organiser, driver, regular (3+ trips), first trip (1-2 trips). At most one badge, or null. */
export function memberBadge(memberId: string, trips: readonly Trip[], today: Day): Badge | null {
  const ended = trips.filter((t) => isOver(t, today))
  const went = ended.filter((t) => t.responses[memberId] === 'yes').length
  if (ended.some((t) => t.proposerId === memberId)) return BADGES.organiser
  if (ended.some((t) => t.cars.some((c) => c.driverId === memberId && c.riders.length > 0))) return BADGES.driver
  if (went >= 3) return BADGES.regular
  if (went >= 1) return BADGES.first
  return null
}

/** The badge for each member who has one, keyed by id. */
export function memberBadges(memberIds: readonly string[], trips: readonly Trip[], today: Day): Record<string, Badge> {
  const out: Record<string, Badge> = {}
  for (const id of memberIds) {
    const b = memberBadge(id, trips, today)
    if (b) out[id] = b
  }
  return out
}
