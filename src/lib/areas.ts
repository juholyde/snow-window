import { AREAS, type Area } from '../config/resorts'

/** Resorts grouped by area, in AREAS order. Areas with no resort are left out; order inside a group is kept. */
export function groupByArea<T>(items: readonly T[], area: (item: T) => Area): { id: Area; label: string; items: T[] }[] {
  return AREAS.map((a) => ({ ...a, items: items.filter((i) => area(i) === a.id) })).filter((g) => g.items.length > 0)
}
