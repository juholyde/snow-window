import { expect, it } from 'vitest'
import { RESORTS } from '../src/config/resorts'
import { groupByArea } from '../src/lib/areas'

it('groups resorts by area in AREAS order, keeps item order, drops empty areas', () => {
  const pick = (...ids: string[]) =>
    ids.map((id) => {
      const resort = RESORTS.find((r) => r.id === id)
      if (!resort) throw new Error(`No resort ${id}`)
      return resort
    })
  const groups = groupByArea(pick('zermatt', 'levi', 'cerler', 'chamonix'), (r) => r.area)
  expect(groups.map((g) => g.id)).toEqual(['spain', 'alps', 'finland'])
  expect(groups.map((g) => g.label)).toEqual(['Spain & Andorra', 'Alps', 'Finland'])
  expect(groups[1]?.items.map((r) => r.id)).toEqual(['zermatt', 'chamonix'])
  expect(groupByArea([], (r: { area: 'spain' }) => r.area)).toEqual([])
})
