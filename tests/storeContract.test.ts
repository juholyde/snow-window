import type { PGlite } from '@electric-sql/pglite'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Area } from '../src/config/resorts'
import { type CrewStore, ERROR_COPY, LocalStore } from '../src/lib/store'
import { SupabaseStore } from '../src/lib/supabaseStore'
import type { TripDraft } from '../src/lib/trips'
import { bootDb, rowsAs } from './helpers/pglite'

/**
 * One table of rules, run against LocalStore (what every component test uses) and against the real
 * SupabaseStore on the migrations in PGlite (what runs live). A rule that drifts between them passes
 * component tests and fails in production.
 */

type Person = CrewStore & { id: string }
type World = {
  /** A new person; with a name they have a profile. */
  person(name?: string): Promise<Person>
  /** A crew owned by `owner`, joined by `others`. */
  crew(owner: Person, ...others: Person[]): Promise<string>
  trip(by: Person, crew: string, over?: Partial<TripDraft>): Promise<string>
  /** A trip marked on. */
  onTrip(by: Person, crew: string, over?: Partial<TripDraft>): Promise<string>
}
type Backend = 'local' | 'shared'

const baseTrip: TripDraft = { resortId: 'baqueira', start: '2027-01-09', end: '2027-01-10', title: '', note: '' }
const astral = (n: number) => '😀'.repeat(n)
const AB = ['2027-01-02', '2027-01-03'] as const

/** The rule's result: 'ok', the database's error code, or 'invalid' for any other refusal (client check or constraint). */
async function outcome(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
    return 'ok'
  } catch (e) {
    const message = (e as Error).message
    return Object.entries(ERROR_COPY).find(([, copy]) => copy === message)?.[0] ?? 'invalid'
  }
}

type Row = {
  rule: string
  expect: string
  /** What the rule's last action returned, when that is part of the rule. */
  returns?: unknown
  act: (w: World) => Promise<unknown>
  /** A drift not fixed yet: that backend does `got` for `reason`. The test pins it, so fixing it fails here. */
  known?: Partial<Record<Backend, { got: string; reason: string }>>
}

const rows: Row[] = [
  // Profiles
  { rule: 'a name of 24 characters is saved', expect: 'ok', act: async (w) => (await w.person()).saveProfile('n'.repeat(24), '⛷️') },
  { rule: 'a name of 25 characters is refused', expect: 'invalid', act: async (w) => (await w.person()).saveProfile('n'.repeat(25), '⛷️') },
  { rule: 'a blank name is refused', expect: 'invalid', act: async (w) => (await w.person()).saveProfile('   ', '⛷️') },
  { rule: 'a name of only zero-width characters is refused', expect: 'invalid', act: async (w) => (await w.person()).saveProfile('​​', '⛷️') },
  {
    rule: 'a bidi control pasted into a name is stripped, not refused',
    expect: 'ok',
    returns: 'Annjohn',
    act: async (w) => {
      const p = await w.person()
      await p.saveProfile('Ann‮john', '⛷️')
      return (await p.profile())?.name
    },
  },
  { rule: '16 emoji count as 16 characters, not as UTF-16 units', expect: 'ok', act: async (w) => (await w.person()).saveProfile('Ann', astral(16)) },
  { rule: '17 emoji are refused', expect: 'invalid', act: async (w) => (await w.person()).saveProfile('Ann', astral(17)) },

  // Free days
  { rule: 'free days need a profile', expect: 'no_profile', act: async (w) => (await w.person()).changeDays([AB[0]], []) },
  { rule: 'the first day of the season is accepted', expect: 'ok', act: async (w) => (await w.person('Ann')).changeDays(['2026-12-01'], []) },
  { rule: 'the day before the season is refused', expect: 'invalid', act: async (w) => (await w.person('Ann')).changeDays(['2026-11-30'], []) },
  { rule: 'the day after the season is refused', expect: 'invalid', act: async (w) => (await w.person('Ann')).changeDays(['2027-05-01'], []) },
  {
    rule: 'changeDays adds and removes only what it is given, so devices merge',
    expect: 'ok',
    returns: ['2027-01-03', '2027-01-10'],
    act: async (w) => {
      const p = await w.person('Ann')
      await p.changeDays([...AB], [])
      return p.changeDays(['2027-01-10', '2027-01-10'], [AB[0]])
    },
  },

  // Crews
  { rule: 'making a crew needs a profile', expect: 'no_profile', act: async (w) => (await w.person()).createCrew('Gang') },
  { rule: 'a crew name of 40 characters is accepted, counted as characters', expect: 'ok', act: async (w) => (await w.person('Ann')).createCrew(astral(40)) },
  { rule: 'a crew name of 41 characters is refused', expect: 'invalid', act: async (w) => (await w.person('Ann')).createCrew('c'.repeat(41)) },
  { rule: 'an unknown invite is refused', expect: 'bad_invite', act: async (w) => (await w.person('Ann')).joinCrew(crypto.randomUUID()) },
  {
    rule: 'the 21st person cannot join a crew',
    expect: 'crew_full',
    act: async (w) => {
      const owner = await w.person('Owner')
      await w.crew(owner)
      const code = (await owner.crews())[0]?.inviteCode as string
      for (let i = 0; i < 19; i++) await (await w.person(`p${i}`)).joinCrew(code)
      return (await w.person('late')).joinCrew(code)
    },
  },
  {
    rule: 'only the owner renames a crew',
    expect: 'not_owner',
    act: async (w) => {
      const [owner, ann] = [await w.person('Owner'), await w.person('Ann')]
      return ann.renameCrew(await w.crew(owner, ann), 'Mine now')
    },
  },
  {
    rule: 'the owner cannot remove themselves',
    expect: 'use_leave',
    act: async (w) => {
      const owner = await w.person('Owner')
      return owner.removeMember(await w.crew(owner), owner.id)
    },
  },
  {
    rule: 'a stranger cannot read a crew',
    expect: 'not_member',
    act: async (w) => {
      const owner = await w.person('Owner')
      return (await w.person('Out')).loadCrew(await w.crew(owner))
    },
  },
  {
    rule: 'a crew needs at least one area',
    expect: 'bad_regions',
    act: async (w) => {
      const owner = await w.person('Owner')
      return owner.setCrewRegions(await w.crew(owner), [])
    },
  },
  {
    rule: 'an unknown area is refused',
    expect: 'bad_regions',
    act: async (w) => {
      const owner = await w.person('Owner')
      return owner.setCrewRegions(await w.crew(owner), ['norway' as Area])
    },
  },

  // Trips
  { rule: 'a trip title of 60 characters is accepted, counted as characters', expect: 'ok', act: async (w) => w.trip(...(await member(w)), { title: astral(60) }) },
  { rule: 'a trip title of 61 characters is refused', expect: 'invalid', act: async (w) => w.trip(...(await member(w)), { title: 'x'.repeat(61) }) },
  { rule: 'a trip of 13 nights is accepted', expect: 'ok', act: async (w) => w.trip(...(await member(w)), { start: '2027-01-01', end: '2027-01-14' }) },
  { rule: 'a trip of 14 nights is refused', expect: 'invalid', act: async (w) => w.trip(...(await member(w)), { start: '2027-01-01', end: '2027-01-15' }) },
  {
    rule: 'a crew holds 40 trips and refuses the 41st',
    expect: 'trips_full',
    act: async (w) => {
      const [p, crew] = await member(w)
      for (let i = 0; i < 40; i++) await w.trip(p, crew)
      return w.trip(p, crew)
    },
  },
  {
    rule: 'only the proposer changes a trip status',
    expect: 'not_your_trip',
    act: async (w) => {
      const [owner, ann] = [await w.person('Owner'), await w.person('Ann')]
      const crew = await w.crew(owner, ann)
      return ann.setTripStatus(await w.trip(owner, crew), 'on')
    },
  },
  {
    rule: 'nobody answers a cancelled trip',
    expect: 'trip_closed',
    act: async (w) => {
      const [owner, ann] = [await w.person('Owner'), await w.person('Ann')]
      const trip = await w.trip(owner, await w.crew(owner, ann))
      await owner.setTripStatus(trip, 'cancelled')
      return ann.respond(trip, 'yes')
    },
  },

  // Cars
  {
    rule: 'cars wait until the trip is on',
    expect: 'trip_not_on',
    act: async (w) => {
      const [p, crew] = await member(w)
      return p.offerCar(await w.trip(p, crew), 2, '')
    },
  },
  {
    rule: 'a car offers 1 to 8 seats',
    expect: 'invalid',
    act: async (w) => {
      const [p, crew] = await member(w)
      return p.offerCar(await w.onTrip(p, crew), 9, '')
    },
  },
  {
    rule: 'one car per driver',
    expect: 'car_exists',
    act: async (w) => {
      const [p, crew] = await member(w)
      const trip = await w.onTrip(p, crew)
      await p.offerCar(trip, 2, '')
      return p.offerCar(trip, 2, '')
    },
  },
  {
    rule: 'a driver cannot take a seat on the trip',
    expect: 'own_car',
    act: async (w) => {
      const [p, crew] = await member(w)
      return p.claimSeat(await p.offerCar(await w.onTrip(p, crew), 2, ''))
    },
  },
  {
    rule: 'a full car refuses the next rider',
    expect: 'car_full',
    act: async (w) => {
      const [owner, ann, ben] = [await w.person('Owner'), await w.person('Ann'), await w.person('Ben')]
      const car = await owner.offerCar(await w.onTrip(owner, await w.crew(owner, ann, ben)), 1, '')
      await ann.claimSeat(car)
      return ben.claimSeat(car)
    },
  },

  // Packing list
  {
    rule: 'a duplicate item is refused whatever its case',
    expect: 'item_exists',
    act: async (w) => {
      const [p, crew] = await member(w)
      const trip = await w.onTrip(p, crew)
      await p.addChecklistItems(trip, ['Boots'])
      return p.addChecklistItems(trip, ['boots'])
    },
  },
  {
    rule: 'an item of 41 characters is refused',
    expect: 'invalid',
    act: async (w) => {
      const [p, crew] = await member(w)
      return p.addChecklistItems(await w.onTrip(p, crew), ['x'.repeat(41)])
    },
  },
  {
    rule: 'adding no items is refused',
    expect: 'bad_item',
    act: async (w) => {
      const [p, crew] = await member(w)
      return p.addChecklistItems(await w.onTrip(p, crew), [])
    },
  },
  {
    rule: 'a list holds 30 items and refuses the 31st',
    expect: 'checklist_full',
    act: async (w) => {
      const [p, crew] = await member(w)
      const trip = await w.onTrip(p, crew)
      await p.addChecklistItems(trip, Array.from({ length: 30 }, (_, i) => `item ${i}`))
      return p.addChecklistItems(trip, ['one more'])
    },
  },

  // Trip log
  {
    rule: 'a verdict waits until the trip is over',
    expect: 'trip_not_over',
    act: async (w) => {
      const [p, crew] = await member(w)
      return p.rateTrip(await w.onTrip(p, crew), 4, '')
    },
  },
]

/** A person with a profile and a crew of their own. */
async function member(w: World): Promise<[Person, string]> {
  const p = await w.person('Ann')
  return [p, await w.crew(p)]
}

/** LocalStore: people share one in-memory storage, as tabs of one browser would. */
function localWorld(): World {
  const storage = new Map<string, string>()
  const kv = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
    removeItem: (k: string) => void storage.delete(k),
  }
  return world(async (named) => {
    const id = crypto.randomUUID()
    const store = Object.assign(new LocalStore(kv, id), { id })
    if (named) await store.saveProfile(named, '⛷️')
    return store
  })
}

/**
 * The real SupabaseStore, its calls run by the migrations in PGlite as the person's own role.
 * The fake client turns `rpc(fn, args)` into a named-argument call, casting by the function's own signature.
 */
function sharedWorld(db: PGlite): World {
  type Signature = { names: string[]; types: string[] }
  let signatures: Promise<Map<string, Signature>> | undefined
  const signature = async (fn: string) => {
    signatures ??= db
      .query<{ name: string; names: string[]; types: string[] }>(
        `select p.proname as name, p.proargnames as names,
                array(select format_type(t, null) from unnest(string_to_array(p.proargtypes::text, ' ')::oid[]) with ordinality u (t, i) order by i) as types
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app_snow_window'`,
      )
      .then((r) => new Map(r.rows.map((x) => [x.name, x])))
    return (await signatures).get(fn) as Signature
  }
  const clientFor = (user: string) =>
    ({
      schema: () => ({
        rpc: async (fn: string, args: Record<string, unknown> = {}) => {
          const sig = await signature(fn)
          const given = Object.keys(args)
          const params = given.map((k) => {
            const v = args[k]
            return sig.types[sig.names.indexOf(k)] === 'jsonb' ? JSON.stringify(v) : v
          })
          const call = given.map((k, i) => `${k} => $${i + 1}::${sig.types[sig.names.indexOf(k)]}`).join(', ')
          try {
            const [row] = await rowsAs(db, user, `select app_snow_window.${fn}(${call}) as r`, params)
            return { data: row?.r ?? null, error: null, status: 200 }
          } catch (e) {
            return { data: null, error: { message: (e as Error).message }, status: 400 }
          }
        },
      }),
    }) as unknown as SupabaseClient
  return world(async (named) => {
    const id = crypto.randomUUID()
    await db.query('insert into auth.users (id) values ($1)', [id])
    const store = Object.assign(new SupabaseStore(clientFor(id), 'http://x/'), { id })
    if (named) await store.saveProfile(named, '⛷️')
    return store
  })
}

function world(person: (named?: string) => Promise<Person>): World {
  const trip = (by: Person, crew: string, over: Partial<TripDraft> = {}) => by.createTrip(crew, { ...baseTrip, ...over })
  return {
    person,
    trip,
    async crew(owner, ...others) {
      const crew = await owner.createCrew('Pyrenees gang')
      const code = (await owner.crews()).find((c) => c.id === crew)?.inviteCode as string
      for (const o of others) await o.joinCrew(code)
      return crew
    },
    async onTrip(by, crew, over) {
      const id = await trip(by, crew, over)
      await by.setTripStatus(id, 'on')
      return id
    },
  }
}

let db: PGlite
beforeAll(async () => {
  db = await bootDb()
})
afterAll(() => db.close())

describe.each<Backend>(['local', 'shared'])('store contract: %s', (backend) => {
  for (const row of rows) {
    const known = row.known?.[backend]
    it(known ? `${row.rule} (known drift)` : row.rule, async () => {
      const w = backend === 'local' ? localWorld() : sharedWorld(db)
      let result: unknown
      const got = await outcome(async () => {
        result = await row.act(w)
      })
      expect(got).toBe(known ? known.got : row.expect)
      if (!known && row.returns !== undefined) expect(result).toEqual(row.returns)
    })
  }
})
