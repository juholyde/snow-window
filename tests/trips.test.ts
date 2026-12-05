import { describe, expect, it } from 'vitest'
import type { Person } from '../src/lib/overlap'
import { LocalStore } from '../src/lib/store'
import { allGoing, awaitingAnswer, checklistCount, cleanDraft, coverage, overlappingTrips, overlapWarning, parseStays, sortTrips, stayPrompt, type Trip, type TripDraft, tally, tripName } from '../src/lib/trips'

const person = (id: string, days: string[]): Person => ({ id, name: id, emoji: '🏂', days, homeCity: null })
const draft = (over: Partial<TripDraft> = {}): TripDraft => ({
  resortId: 'baqueira',
  start: '2027-03-26',
  end: '2027-03-29',
  title: '',
  note: '',
  ...over,
})
const memory = () => {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  }
}

const trip = (over: Partial<Trip> = {}): Trip => ({
  id: 't', proposerId: 'a', resortId: 'cerler', start: '2027-01-02', end: '2027-01-02', title: null, note: null,
  status: 'open', createdAt: '0', responses: {}, stayBudget: null, driving: null, stays: [], bookedStay: null, cars: [], checklist: [], albumUrl: null, log: [], ...over,
})

describe('stay prompt and paste', () => {
  it('asks for STAY lines with the trip, crew and wishes in it', () => {
    const t = trip({ resortId: 'baqueira', start: '2027-01-08', end: '2027-01-10', note: 'sauna please',
      stayBudget: 50, driving: false, responses: { a: 'yes', b: 'maybe', c: 'no' } })
    const prompt = stayPrompt(t, [person('a', []), person('b', []), person('c', [])])
    expect(prompt).toContain('Baqueira')
    expect(prompt).toContain('2 nights')
    expect(prompt).toContain('2 people')
    expect(prompt).toContain('€50')
    expect(prompt).toContain('No car')
    expect(prompt).toContain('sauna please')
    expect(prompt).toContain('STAY | name |')
  })

  it('reads STAY lines out of a chatty answer, tolerating markdown, € signs and decimal commas', () => {
    const answer = [
      'Here are three options:',
      '```',
      'STAY | Hotel Tuca | https://example.com/tuca | €62,50 | Ski-in, ski-out',
      '- stay | Flat in Vielha | [book](https://example.com/vielha) | 38 | Cheap, 15 min drive | sleeps 6',
      'STAY | Refugi | no link | ? |',
      '3. **STAY | Lodge | https://example.com/lodge | 55 | Has a sauna.**',
      '```',
      'Enjoy!',
    ].join('\n')
    expect(parseStays(answer)).toEqual([
      { name: 'Hotel Tuca', url: 'https://example.com/tuca', price: 63, why: 'Ski-in, ski-out' },
      { name: 'Flat in Vielha', url: 'https://example.com/vielha', price: 38, why: 'Cheap, 15 min drive | sleeps 6' },
      { name: 'Refugi', url: null, price: null, why: null },
      { name: 'Lodge', url: 'https://example.com/lodge', price: 55, why: 'Has a sauna.' },
    ])
    expect(() => parseStays('Sorry, I cannot browse.')).toThrow(/STAY/)
  })
})

describe('cleanDraft', () => {
  it('refuses what the database would', () => {
    expect(() => cleanDraft(draft({ end: '2027-04-20' }))).toThrow(/at most/)
    expect(() => cleanDraft(draft({ end: '2027-03-20' }))).toThrow(/before/)
    expect(() => cleanDraft(draft({ resortId: 'nowhere' }))).toThrow(/resort/)
  })
})

it('splits people into free for the whole trip and missing some of it, ignoring empty rows', () => {
  const people = [
    person('a', ['2027-03-26', '2027-03-27']),
    person('b', ['2027-03-26']),
    person('c', []),
  ]
  const c = coverage({ start: '2027-03-26', end: '2027-03-27' }, people)
  expect([c.free.map((p) => p.id), c.miss.map((p) => p.id)]).toEqual([['a'], ['b']])
})

it('tallies answers with everyone else as not answered, and sorts on > open > cancelled', () => {
  const t = (id: string, status: Trip['status'], createdAt: string): Trip => ({
    ...trip(), id, status, createdAt, responses: { a: 'yes', b: 'no' },
  })
  const people = [person('a', []), person('b', []), person('c', [])]
  const result = tally(t('x', 'open', '1'), people)
  expect([result.yes, result.no, result.none].map((g) => g.map((p) => p.id))).toEqual([['a'], ['b'], ['c']])
  expect(sortTrips([t('1', 'cancelled', '3'), t('2', 'open', '1'), t('3', 'on', '0'), t('4', 'open', '2')]).map((x) => x.id))
    .toEqual(['3', '4', '2', '1'])
})

describe('LocalStore trips', () => {
  it('lets members answer, only the proposer close, and drops a removed member\'s trips', async () => {
    const storage = memory()
    const me = new LocalStore(storage, 'me')
    const laura = new LocalStore(storage, 'laura')
    const outsider = new LocalStore(storage, 'out')
    for (const [s, n] of [[me, 'Juho'], [laura, 'Laura'], [outsider, 'Out']] as const) await s.saveProfile(n, '🏂')
    const crewId = await me.createCrew('Gang')
    await laura.joinCrew((await me.crews())[0]?.inviteCode ?? '')

    const mine = await me.createTrip(crewId, draft())
    const hers = await laura.createTrip(crewId, draft({ title: 'Hers' }))
    await laura.respond(mine, 'maybe')
    await expect(outsider.respond(mine, 'yes')).rejects.toThrow(/not in that crew/)
    await expect(laura.setTripStatus(mine, 'on')).rejects.toThrow(/suggested/)
    await me.setTripStatus(mine, 'on')
    const trips = (await me.loadCrew(crewId)).trips
    expect(trips.find((t) => t.id === mine)).toMatchObject({ status: 'on', responses: { me: 'yes', laura: 'maybe' } })

    await me.removeMember(crewId, 'laura')
    const left = (await me.loadCrew(crewId)).trips
    expect(left.map((t) => t.id)).toEqual([mine])
    expect(left[0]?.responses).toEqual({ me: 'yes' })
    expect(left.some((t) => t.id === hers)).toBe(false)
  })

  it('opens a packing list once the trip is on: add, tick, remove, limits, and a leaver keeps items but loses ticks', async () => {
    const storage = memory()
    const me = new LocalStore(storage, 'me')
    const laura = new LocalStore(storage, 'laura')
    const ben = new LocalStore(storage, 'ben')
    const outsider = new LocalStore(storage, 'out')
    for (const [s, n] of [[me, 'Juho'], [laura, 'Laura'], [ben, 'Ben'], [outsider, 'Out']] as const) await s.saveProfile(n, '🏂')
    const crewId = await me.createCrew('Gang')
    const code = (await me.crews())[0]?.inviteCode ?? ''
    await laura.joinCrew(code)
    await ben.joinCrew(code)
    const tripId = await me.createTrip(crewId, draft())
    const items = async () => (await me.loadCrew(crewId)).trips[0]?.checklist ?? []
    const idOf = async (text: string) => (await items()).find((i) => i.text === text)?.id ?? ''

    await expect(laura.addChecklistItems(tripId, ['Boots'])).rejects.toThrow(/marked on/)
    await me.setTripStatus(tripId, 'on')
    await expect(outsider.addChecklistItems(tripId, ['Boots'])).rejects.toThrow(/not in that crew/)
    await laura.addChecklistItems(tripId, ['  Ski   pass ', 'Boots'])
    expect((await items()).map((i) => i.text)).toEqual(['Ski pass', 'Boots'])

    await expect(laura.addChecklistItems(tripId, [''])).rejects.toThrow(/up to 40/)
    await expect(laura.addChecklistItems(tripId, ['x'.repeat(41)])).rejects.toThrow(/up to 40/)
    await expect(laura.addChecklistItems(tripId, [])).rejects.toThrow(/up to 40/)
    await expect(laura.addChecklistItems(tripId, ['boots'])).rejects.toThrow(/already on the list/)
    await expect(laura.addChecklistItems(tripId, ['Gloves', 'gloves'])).rejects.toThrow(/already on the list/)

    const pass = await idOf('Ski pass')
    await me.tickChecklistItem(pass, true)
    await me.tickChecklistItem(pass, true)
    await laura.tickChecklistItem(pass, true)
    await laura.tickChecklistItem(pass, false)
    expect(await items()).toMatchObject([{ text: 'Ski pass', addedBy: 'laura', have: ['me'] }, { text: 'Boots', have: [] }])

    await expect(ben.removeChecklistItem(await idOf('Boots'))).rejects.toThrow(/added an item/)
    await laura.removeChecklistItem(await idOf('Boots'))
    await laura.addChecklistItems(tripId, ['Helmet'])
    await me.removeChecklistItem(await idOf('Helmet'))

    await ben.addChecklistItems(tripId, ['Goggles'])
    await ben.tickChecklistItem(pass, true)
    await me.removeMember(crewId, 'ben')
    expect(await items()).toMatchObject([{ text: 'Ski pass', have: ['me'] }, { text: 'Goggles', addedBy: 'ben' }])

    await me.removeChecklistItem(await idOf('Goggles'))
    await me.addChecklistItems(tripId, Array.from({ length: 29 }, (_, i) => `Item ${i}`))
    await expect(me.addChecklistItems(tripId, ['One more'])).rejects.toThrow(/up to 30/)
    await me.removeChecklistItem(await idOf('Item 0'))
    await expect(me.addChecklistItems(tripId, ['A', 'B'])).rejects.toThrow(/up to 30/)
    expect(await items()).toHaveLength(29)
  })
})

it('checklistCount counts ticks from the people going only', () => {
  const people = [person('a', []), person('b', []), person('c', [])]
  const t = trip({ responses: { a: 'yes', b: 'yes', c: 'no' } })
  expect(checklistCount(t, { id: 'i', addedBy: 'a', text: 'Boots', have: ['a', 'c'] }, people)).toEqual({ have: 1, going: 2 })
})

describe('awaitingAnswer', () => {
  it('counts open and on trips I have not answered, and drops once I answer', () => {
    const trips = [
      trip({ id: '1' }),
      trip({ id: '2', status: 'on', responses: { b: 'yes' } }),
      trip({ id: '3', responses: { me: 'no' } }),
      trip({ id: '4', status: 'cancelled' }),
    ]
    expect(awaitingAnswer(trips, 'me')).toBe(2)
    expect(awaitingAnswer(trips.map((t) => ({ ...t, responses: { ...t.responses, me: 'maybe' } })), 'me')).toBe(0)
  })
})

it('allGoing needs two or more people, all yes, and a trip that is not cancelled', () => {
  const people = [person('a', []), person('b', [])]
  const go = (responses: Trip['responses'], status: Trip['status'] = 'open') => ({ ...trip(), status, responses })
  expect(allGoing(go({ a: 'yes', b: 'yes' }), people)).toBe(true)
  expect(allGoing(go({ a: 'yes', b: 'maybe' }), people)).toBe(false)
  expect(allGoing(go({ a: 'yes' }), people)).toBe(false)
  expect(allGoing(go({ a: 'yes', b: 'yes' }, 'cancelled'), people)).toBe(false)
  expect(allGoing(go({ a: 'yes' }), [people[0] as Person])).toBe(false)
})

describe('overlappingTrips', () => {
  const t = (id: string, start: string, end: string, status: Trip['status'] = 'open') => trip({ id, start, end, status })
  const ids = (list: Trip[]) => list.map((x) => x.id)

  it('counts a shared first or last day, and misses a day either side', () => {
    const trips = [t('a', '2026-12-09', '2026-12-13')]
    expect(ids(overlappingTrips(trips, { start: '2026-12-13', end: '2026-12-15' }))).toEqual(['a'])
    expect(ids(overlappingTrips(trips, { start: '2026-12-07', end: '2026-12-09' }))).toEqual(['a'])
    expect(ids(overlappingTrips(trips, { start: '2026-12-10', end: '2026-12-10' }))).toEqual(['a'])
    expect(overlappingTrips(trips, { start: '2026-12-14', end: '2026-12-15' })).toEqual([])
    expect(overlappingTrips(trips, { start: '2026-12-07', end: '2026-12-08' })).toEqual([])
  })

  it('ignores cancelled trips and keeps on and open ones', () => {
    const trips = [t('x', '2026-12-09', '2026-12-13', 'cancelled'), t('y', '2026-12-09', '2026-12-13', 'on'), t('z', '2026-12-10', '2026-12-10')]
    expect(ids(overlappingTrips(trips, { start: '2026-12-10', end: '2026-12-11' }))).toEqual(['y', 'z'])
  })

  it('words one overlap by name and dates, several as a count', () => {
    const a = trip({ resortId: 'baqueira', start: '2026-12-09', end: '2026-12-13' })
    const b = trip({ title: 'Easter', start: '2026-12-28', end: '2027-01-02' })
    expect(overlapWarning([a])).toBe(`Overlaps ${tripName(a)}, 9–13 Dec.`)
    expect(overlapWarning([a, b])).toBe(`Overlaps 2 trips: ${tripName(a)}, 9–13 Dec; Easter, 28 Dec – 2 Jan.`)
    expect(overlapWarning([])).toBe('')
  })
})
