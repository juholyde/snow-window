// @vitest-environment happy-dom
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RESORTS } from '../src/config/resorts'
import { LocalStore, storeError } from '../src/lib/store'
import { closeApps, openApp, resetBrowser, seedCrew, seedTrip, storeFor } from './helpers/app'

beforeEach(resetBrowser)
afterEach(closeApps)

const text = () => document.body.textContent ?? ''
const click = async (el: Element | null | undefined) => {
  if (!el) throw new Error('Nothing to click')
  ;(el as HTMLElement).click()
  await flushPromises()
}
const buttonNamed = (name: string | RegExp) =>
  [...document.querySelectorAll('button')].find((b) => (typeof name === 'string' ? b.textContent?.trim() === name : name.test(b.textContent ?? '')))
const buttonNamedLabel = (label: string) => document.querySelector(`button[aria-label="${label}"]`)
const typeInto = async (el: Element | null, value: string) => {
  const input = el as HTMLInputElement
  input.value = value
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}
/** A tap on one of my row's cells: pointer down there, pointer up on the timeline. */
const tapDay = async (day: string) => {
  const cell = document.querySelector(`.row.editable [data-day="${day}"]`)
  if (!cell) throw new Error(`No editable cell for ${day}`)
  cell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 }))
  cell.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1 }))
  await flushPromises()
}
const tab = (name: RegExp) => [...document.querySelectorAll('[role=tab]')].find((t) => name.test(t.textContent ?? ''))

it('marking days on my row moves the count and the overlap, and is saved', async () => {
  await openApp('ann')
  // First visit: start a crew through the welcome card.
  await typeInto(document.querySelector('input.name-input'), 'Ann')
  await typeInto(document.querySelector('input[placeholder="Pyrenees gang"]'), 'Pyrenees gang')
  await click(buttonNamed('Create crew'))
  expect(text()).toContain('you · 0 days')
  expect(text()).toContain('0/1 marked')

  await tapDay('2026-12-05')
  await tapDay('2026-12-06')

  expect(text()).toContain('you · 2 days')
  expect(text()).toContain('1/1 marked')
  expect(document.querySelector('[aria-label="Sat 5 Dec: 1 of 1 free"]')).not.toBeNull()
  // Saved to the store, not only drawn.
  expect((await storeFor('ann').profile())?.days).toEqual(['2026-12-05', '2026-12-06'])

  // Tapping a marked day again clears it.
  await tapDay('2026-12-06')
  expect(text()).toContain('you · 1 days')
})

it('a second device of mine merges with this one instead of overwriting it', async () => {
  await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann', days: ['2026-12-05', '2026-12-06'] }])
  await openApp('ann')
  // Ann's phone, before this board's next poll: adds one day and clears another.
  await storeFor('ann').changeDays(['2026-12-12'], ['2026-12-06'])

  // This board still shows the old list; a tap here saves only that tap.
  await tapDay('2026-12-13')
  expect((await storeFor('ann').profile())?.days).toEqual(['2026-12-05', '2026-12-12', '2026-12-13'])
  // The answer brings the phone's edits onto this board without a reload.
  expect(text()).toContain('you · 3 days')
  const mine = (day: string) => document.querySelector(`.row.editable [data-day="${day}"]`)?.getAttribute('aria-selected')
  expect(['2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13'].map(mine)).toEqual(['true', 'false', 'true', 'true'])
})

it('a second person joins by invite link and lands in the crew', async () => {
  const { code, ownerStore } = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann', days: ['2026-12-05'] }])
  location.hash = `#join=${code}`
  await openApp('ben')

  expect(text()).toContain('Join Pyrenees gang')
  await click(buttonNamed('Join as new'))
  await typeInto(document.querySelector('input.name-input'), 'Ben')
  await click(buttonNamed('Join the crew'))

  expect(text()).toContain("You're in Pyrenees gang")
  // Ben sees Ann's row on the shared board, and the invite is gone from the address.
  expect(text()).toContain('Ann')
  expect(text()).toContain('1/2 marked')
  expect(location.hash).toBe('')
  expect((await ownerStore.crews())[0]?.members).toBe(2)
})

it('answering Going updates the tally and clears the unanswered badge', async () => {
  const seed = await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann', days: ['2026-12-05', '2026-12-06'] },
    { id: 'ben', name: 'Ben', days: ['2026-12-05', '2026-12-06'] },
  ])
  await seedTrip(seed, { start: '2026-12-05', end: '2026-12-06' })
  await openApp('ben')

  await click(tab(/Trips/))
  expect(text()).toContain('Your answer?')
  expect(document.querySelector('.tab-count')?.getAttribute('aria-label')).toBe('1 trip waiting for your answer')
  const going = () => buttonNamed('Going')
  expect(going()?.getAttribute('aria-pressed')).toBe('false')
  expect(document.querySelector('.tally .g-yes')?.textContent).toContain('Going 1')

  await click(going())

  expect(text()).not.toContain('Your answer?')
  expect(going()?.getAttribute('aria-pressed')).toBe('true')
  expect(document.querySelector('.tally .g-yes')?.textContent).toContain('Going 2')
  expect((await storeFor('ann').loadCrew(seed.crewId)).trips[0]?.responses).toMatchObject({ ann: 'yes', ben: 'yes' })
})

it('pasted STAY lines become places, a vote counts, and Booked it shows the booked place', async () => {
  const seed = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann', days: ['2026-12-05', '2026-12-06', '2026-12-07'] }])
  await seedTrip(seed, { start: '2026-12-05', end: '2026-12-07', on: true })
  await openApp('ann')

  await click(tab(/Trips/))
  await click(buttonNamed(/Paste answer/))
  await typeInto(
    document.querySelector('textarea[aria-label="The chatbot\'s answer"]'),
    'Sure! Here you go\nSTAY | Hotel Tuca | https://example.com/tuca | 60 | Ski-in, ski-out\nSTAY | Chalet Aran | https://example.com/aran | 45 | Sauna',
  )
  await click(buttonNamed('Add places'))
  expect(text()).toContain('2 places added.')
  expect(text()).toContain('Hotel Tuca')
  expect(text()).toContain('Chalet Aran')
  expect(text()).not.toContain('Booked:')

  const vote = document.querySelector<HTMLElement>('button.vote')
  expect(vote?.getAttribute('aria-pressed')).toBe('false')
  expect(vote?.getAttribute('aria-label')).toBe('Vote for Hotel Tuca (0 votes)')
  expect(buttonNamedLabel('Mark Hotel Tuca as booked')).toBeTruthy()
  await click(vote)
  expect(document.querySelector('button.vote[aria-pressed=true]')?.textContent).toContain('1')

  // Book the second place, found by its row.
  const row = [...document.querySelectorAll('.stay-options li')].find((li) => li.textContent?.includes('Chalet Aran'))
  await click([...(row?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.trim() === 'Booked it'))

  expect(text()).toContain('Booked: Chalet Aran')
  const booked = (await storeFor('ann').loadCrew(seed.crewId)).trips[0]
  expect(booked?.stays.find((s) => s.id === booked.bookedStay)?.name).toBe('Chalet Aran')
})

it('the last Going shows the Rufus banner once, and it does not come back after dismissing', async () => {
  const seed = await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann', days: ['2026-12-05', '2026-12-06'] },
    { id: 'ben', name: 'Ben', days: ['2026-12-05', '2026-12-06'] },
  ])
  await seedTrip(seed, { start: '2026-12-05', end: '2026-12-06' })
  await storeFor('ann').respond((await storeFor('ann').loadCrew(seed.crewId)).trips[0]?.id ?? '', 'yes')
  const app = await openApp('ben')
  await click(tab(/Trips/))
  expect(document.querySelector('.celebrate')).toBeNull()

  await click(buttonNamed('Going'))
  expect(document.querySelector('.celebrate')).not.toBeNull()
  expect(document.querySelector('.celebrate img')?.getAttribute('src')).toContain('rufus-snowboard')

  await click(document.querySelector('.celebrate button'))
  expect(document.querySelector('.celebrate')).toBeNull()
  app.unmount()
  await openApp('ben')
  await click(tab(/Trips/))
  expect(document.querySelector('.celebrate')).toBeNull()
})

it('days can be marked by keyboard: roving stop, Space toggles, Shift+Arrow paints a range', async () => {
  await openApp('ann')
  await typeInto(document.querySelector('input.name-input'), 'Ann')
  await typeInto(document.querySelector('input[placeholder="Pyrenees gang"]'), 'Pyrenees gang')
  await click(buttonNamed('Create crew'))

  const own = () => document.querySelector('.row.editable') as HTMLElement
  expect(own().querySelectorAll('[tabindex="0"]').length).toBe(1)
  const cell = (day: string) => own().querySelector(`[data-day="${day}"]`) as HTMLElement
  const key = async (el: Element, k: string, shiftKey = false, type = 'keydown') => {
    el.dispatchEvent(new KeyboardEvent(type, { key: k, shiftKey, bubbles: true, cancelable: true }))
    await flushPromises()
  }

  cell('2026-12-05').focus()
  expect(cell('2026-12-05').getAttribute('aria-label')).toBe('Sat 5 Dec, Ann (you), not marked, 0 of 0 free')
  await key(cell('2026-12-05'), ' ')
  expect(cell('2026-12-05').getAttribute('aria-label')).toContain('free,')
  expect((await storeFor('ann').profile())?.days).toEqual(['2026-12-05'])

  await key(cell('2026-12-05'), 'ArrowRight')
  expect(document.activeElement).toBe(cell('2026-12-06'))
  expect(own().querySelectorAll('[tabindex="0"]').length).toBe(1)
  await key(cell('2026-12-06'), 'ArrowRight', true)
  await key(cell('2026-12-07'), 'ArrowRight', true)
  await key(cell('2026-12-08'), 'Shift', true, 'keyup')
  expect((await storeFor('ann').profile())?.days).toEqual(['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'])
})

it('my own row is listed first on the board, above longer-standing members', async () => {
  const { code } = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann', days: ['2026-12-05'] }])
  location.hash = `#join=${code}`
  await openApp('ben')
  await click(buttonNamed('Join as new'))
  await typeInto(document.querySelector('input.name-input'), 'Ben')
  await click(buttonNamed('Join the crew'))

  const rows = [...document.querySelectorAll('.person-name strong')].map((e) => e.textContent)
  expect(rows).toEqual(['Ben', 'Ann'])
})

it('suggesting a trip focuses and highlights its card heading, and the status region says it', async () => {
  await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann', days: ['2026-12-05', '2026-12-06'] },
    { id: 'ben', name: 'Ben', days: ['2026-12-05', '2026-12-06'] },
  ])
  await openApp('ann')
  await click(tab(/Trips/))
  await click(document.querySelector('button.pick'))
  await click(buttonNamed(/Suggest to the crew/))

  const card = document.querySelector('[data-trip]')
  expect(card).not.toBeNull()
  expect(document.activeElement).toBe(card?.querySelector('h3'))
  expect(card?.classList.contains('fresh')).toBe(true)
  const status = document.querySelector('[role=status][aria-live=polite]')
  expect(status?.textContent).toContain('Suggested. The crew can answer now.')
  expect(document.querySelectorAll('[role=status]').length).toBe(1)
})

it('Mark it on and Booked it keep focus on a stable target', async () => {
  const seed = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann', days: ['2026-12-05', '2026-12-06', '2026-12-07'] }])
  await seedTrip(seed, { start: '2026-12-05', end: '2026-12-07' })
  await openApp('ann')
  await click(tab(/Trips/))
  await click(buttonNamed('Mark it on'))
  expect(document.activeElement?.tagName).toBe('H3')

  await click(buttonNamed(/Paste answer/))
  await typeInto(document.querySelector('textarea'), 'STAY | Hotel Tuca | https://example.com/tuca | 60 | Ski-in')
  await click(buttonNamed('Add places'))
  expect(document.activeElement?.id).toMatch(/^stay-/)

  await click(buttonNamed('Booked it'))
  expect(document.activeElement?.textContent?.trim()).toBe('Not booked')
})

it('Copy nudge names the people who have not answered, and is hidden when only I am left', async () => {
  const written: string[] = []
  vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => void written.push(t) } })
  const days = ['2026-12-05', '2026-12-06']
  const seed = await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann', days },
    { id: 'ben', name: 'Ben', days },
    { id: 'cy', name: 'Cy', days },
  ])
  await seedTrip(seed, { start: '2026-12-05', end: '2026-12-06' })
  await openApp('ben')
  await click(tab(/Trips/))

  expect(document.querySelector('.waiting-on')?.textContent).toContain('Cy')
  expect(document.querySelector('.waiting-on')?.textContent).not.toContain('Ben')
  await click(buttonNamed(/Copy nudge/))
  expect(written[0]).toContain('Cy: can you answer the Powder run trip')
  expect(written[0]).not.toContain('Ben')

  closeApps()
  const tripId = (await storeFor('ann').loadCrew(seed.crewId)).trips[0]?.id ?? ''
  await storeFor('cy').respond(tripId, 'maybe')
  await openApp('ben')
  await click(tab(/Trips/))
  expect(document.querySelector('.waiting-on')).toBeNull()
  expect(buttonNamed(/Copy nudge/)).toBeUndefined()
})

it('the board lists who has not marked days, copies a nudge, and hides when all have marked', async () => {
  const written: string[] = []
  vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => void written.push(t) } })
  const days = ['2026-12-05']
  const seed = await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann', days },
    { id: 'ben', name: 'Ben' },
    { id: 'cy', name: 'Cy' },
  ])
  await openApp('ann')
  const list = () => document.querySelector('.unmarked')
  expect(list()?.textContent).toContain('Ben')
  expect(list()?.textContent).toContain('Cy')
  expect(list()?.textContent).not.toContain('Ann')
  await click(buttonNamed(/Copy nudge/))
  expect(written[0]).toContain('Ben')
  expect(written[0]).toContain('Cy')
  expect(written[0]).not.toContain('Ann')
  expect(written[0]).toContain(seed.code)

  closeApps()
  resetBrowser()
  await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann', days },
    { id: 'ben', name: 'Ben', days },
  ])
  await openApp('ann')
  expect(list()).toBeNull()
})

it('one person offers a car and another takes a seat, then a full car stays full', async () => {
  const seed = await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann', days: ['2026-12-05'] },
    { id: 'ben', name: 'Ben', days: ['2026-12-05'] },
  ])
  await seedTrip(seed, { start: '2026-12-05', end: '2026-12-05', on: true })
  await openApp('ann')
  await click(tab(/Trips/))
  await click(buttonNamed("I'm driving"))
  await typeInto(document.querySelector('input[aria-label="Note for the car (optional)"]'), 'Leaves 7am')
  await click(buttonNamedLabel('One seat fewer'))
  await click(buttonNamedLabel('One seat fewer'))
  await click(buttonNamed('Offer car'))
  expect(text()).toContain('You drive')
  expect(text()).toContain('1 of 1 seat free')
  expect(buttonNamedLabel('Take a seat in the car')).toBeNull()

  closeApps()
  await openApp('ben')
  await click(tab(/Trips/))
  expect(text()).toContain('Ann drives')
  await click(buttonNamedLabel('Take a seat in Ann car'))
  expect(text()).toContain('0 of 1 seat free')
  const car = (await storeFor('ben').loadCrew(seed.crewId)).trips[0]?.cars[0]
  expect(car).toMatchObject({ seats: 1, note: 'Leaves 7am', riders: ['ben'] })
  await click(buttonNamed('Leave seat'))
  expect((await storeFor('ben').loadCrew(seed.crewId)).trips[0]?.cars[0]?.riders).toEqual([])
})

it('the packing list: add the usual four and one more, tick one, and the count follows who is going', async () => {
  const seed = await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann', days: ['2026-12-05'] },
    { id: 'ben', name: 'Ben', days: ['2026-12-05'] },
  ])
  const tripId = await seedTrip(seed, { start: '2026-12-05', end: '2026-12-05', on: true })
  await storeFor('ben').respond(tripId, 'yes')
  const card = () => document.querySelector('[data-trip]') as HTMLElement
  const row = (name: string) => [...card().querySelectorAll('[data-item]')].find((li) => li.textContent?.includes(name))
  await openApp('ann')
  await click(tab(/Trips/))
  await click(buttonNamed('Add the usual four'))
  for (const name of ['Ski pass', 'Boots', 'Helmet', 'Snow chains']) expect(row(name)).toBeTruthy()

  const input = document.querySelector(`#checklist-add-${tripId}`)
  await typeInto(input, 'Sunscreen')
  await click(buttonNamed('Add'))
  expect(row('Sunscreen')).toBeTruthy()
  expect(document.activeElement).toBe(input)

  const tick = (who: string) => card().querySelector(`button[aria-label="I have ${who}"]`)
  await click(tick('Helmet'))
  expect(tick('Helmet')?.getAttribute('aria-pressed')).toBe('true')
  expect(row('Helmet')?.textContent).toContain('1 of 2 going')

  closeApps()
  await openApp('ben')
  await click(tab(/Trips/))
  expect(buttonNamedLabel('Remove Helmet')).toBeNull()
  await click(tick('Helmet'))
  expect(row('Helmet')?.textContent).toContain('2 of 2 going')
  const helmet = (await storeFor('ben').loadCrew(seed.crewId)).trips[0]?.checklist.find((i) => i.text === 'Helmet')
  expect(helmet?.have.sort()).toEqual(['ann', 'ben'])
})

it('an on trip that is over asks How was it?: stars save at a tap, a line and an album link save, and others show', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 10, 12))
  const seed = await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann' },
    { id: 'ben', name: 'Ben' },
  ])
  const past = await seedTrip(seed, { start: '2026-12-05', end: '2026-12-06', on: true })
  const ahead = await seedTrip(seed, { start: '2026-12-19', end: '2026-12-20', on: true })
  await storeFor('ben').rateTrip(past, 5, 'Bluebird all day')
  await openApp('ann')
  await click(tab(/Trips/))
  const card = (id: string) => document.querySelector(`[data-trip="${id}"]`) as HTMLElement
  expect(card(ahead).textContent).not.toContain('How was it?')
  expect(card(past).textContent).toContain('How was it?')
  expect(card(past).textContent).toContain('Bluebird all day')
  const verdicts = async () => (await storeFor('ann').loadCrew(seed.crewId)).trips.find((t) => t.id === past)

  const star = (n: number) => card(past).querySelector(`button[aria-label="${n} of 5 stars"]`)
  await click(star(4))
  expect(star(4)?.getAttribute('aria-pressed')).toBe('true')
  expect((await verdicts())?.log.find((v) => v.userId === 'ann')).toEqual({ userId: 'ann', stars: 4, line: null })

  await typeInto(card(past).querySelector(`#log-line-${past}`), '  Icy   morning ')
  await click([...card(past).querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save'))
  expect((await verdicts())?.log.find((v) => v.userId === 'ann')?.line).toBe('Icy morning')
  expect(card(past).textContent).toContain('4.5')
  expect(card(past).textContent).toContain('from 2 verdicts')

  await typeInto(card(past).querySelector(`#log-album-${past}`), 'https://photos.app.goo.gl/abc')
  await click([...card(past).querySelectorAll('.log-album button')].find((b) => b.textContent?.trim() === 'Save'))
  expect((await verdicts())?.albumUrl).toBe('https://photos.app.goo.gl/abc')
  const link = card(past).querySelector<HTMLAnchorElement>('a.album-link')
  expect(link?.href).toBe('https://photos.app.goo.gl/abc')
  expect(link?.textContent).toContain('photos.app.goo.gl')
  vi.useRealTimers()
})

const chips = () => [...document.querySelectorAll('.resort-chips .chip')].map((c) => c.textContent?.trim())
const toggleArea = async (label: string) => {
  const box = [...document.querySelectorAll<HTMLInputElement>('.crew-regions input')].find((i) => i.parentElement?.textContent?.includes(label))
  if (!box) throw new Error(`No area ${label}`)
  box.checked = !box.checked
  box.dispatchEvent(new Event('change'))
  await flushPromises()
}

it('crew areas decide the resort chips: Spain by default, Alps added, Spain removed, never none', async () => {
  await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann' }])
  await openApp('ann')
  await click(tab(/Trips/))
  expect(chips()).toContain('Baqueira-Beret')
  expect(chips()).not.toContain('Zermatt')

  await toggleArea('Alps')
  const headings = [...document.querySelectorAll('.resort-chips .group-label')].map((h) => h.textContent)
  expect(headings).toEqual(['Spain & Andorra', 'Alps'])
  expect(chips()).toContain('Zermatt')
  expect(chips()).toContain('Baqueira-Beret')

  await toggleArea('Spain')
  expect(chips()).toContain('Zermatt')
  expect(chips()).not.toContain('Baqueira-Beret')
  // The selected resort moved off Spain with it, and the last area can't be turned off.
  expect(document.querySelector('.resort-chips .chip.on')).not.toBeNull()
  const only = [...document.querySelectorAll<HTMLInputElement>('.crew-regions input')].filter((i) => i.checked)
  expect(only.map((i) => i.disabled)).toEqual([true])
  expect((await storeFor('ann').crews())[0]?.regions).toEqual(['alps'])
})

it('a home city shows my distance on the suggest form, and without one a link opens the profile', async () => {
  await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann' }])
  await openApp('ann')
  await click(tab(/Trips/))
  expect(document.querySelector('.pick-place .t-setup')).not.toBeNull()
  await click(document.querySelector('.pick-place .t-setup'))
  expect(document.querySelector('dialog.account')).not.toBeNull()
  closeApps()

  await storeFor('ann').setHomeCity('madrid')
  await openApp('ann')
  await click(tab(/Trips/))
  expect(document.querySelector('.pick-place .t-setup')).toBeNull()
  expect(document.querySelector('.pick-place .t-mine')?.textContent).toMatch(/From Madrid: .*km/)
})

const undoButton = () => buttonNamed('Undo')

it('Cancel trip is in the More menu, acts at once, and Undo puts the status back', async () => {
  const seed = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann', days: ['2026-12-05', '2026-12-06'] }])
  const tripId = await seedTrip(seed, { start: '2026-12-05', end: '2026-12-06', on: true })
  await openApp('ann')
  await click(tab(/Trips/))

  // One primary button, the rest behind More; Cancel trip is last.
  const footer = document.querySelector('.trip-actions')
  expect([...(footer?.querySelectorAll(':scope > button') ?? [])].map((b) => b.textContent?.trim())).toEqual(['Copy summary', 'More'])
  expect([...document.querySelectorAll('[role=menuitem]')].at(-1)?.textContent?.trim()).toBe('Cancel trip')

  await click(document.querySelector('[data-more=cancel]'))
  expect((await storeFor('ann').loadCrew(seed.crewId)).trips[0]?.status).toBe('cancelled')
  expect(document.querySelector('.undo-toast')?.textContent).toContain('Trip cancelled.')
  expect(document.querySelector('[role=status]')?.textContent).toContain('Trip cancelled.')

  await click(undoButton())
  expect((await storeFor('ann').loadCrew(seed.crewId)).trips.find((t) => t.id === tripId)?.status).toBe('on')
  expect(document.querySelector('.undo-toast')).toBeNull()
  expect(document.activeElement?.tagName).toBe('H3')
})

it('Remove place waits on Undo: hidden at once, kept by Undo, deleted when the toast expires', async () => {
  const seed = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann', days: ['2026-12-05', '2026-12-06', '2026-12-07'] }])
  const tripId = await seedTrip(seed, { start: '2026-12-05', end: '2026-12-07', on: true })
  await seed.ownerStore.addStays(tripId, [
    { name: 'Hotel Tuca', url: null, price: 60, why: null },
    { name: 'Chalet Aran', url: null, price: 45, why: null },
  ])
  await openApp('ann')
  await click(tab(/Trips/))
  const stays = async () => (await storeFor('ann').loadCrew(seed.crewId)).trips[0]?.stays.map((s) => s.name).sort()

  await click(buttonNamedLabel('Remove Hotel Tuca'))
  expect(text()).not.toContain('Hotel Tuca')
  expect(text()).toContain('Chalet Aran')
  expect(document.querySelector('.undo-toast')?.textContent).toContain('Place removed.')
  expect(await stays()).toEqual(['Chalet Aran', 'Hotel Tuca'])

  await click(undoButton())
  expect(text()).toContain('Hotel Tuca')
  expect(await stays()).toEqual(['Chalet Aran', 'Hotel Tuca'])

  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    await click(buttonNamedLabel('Remove Hotel Tuca'))
    expect(await stays()).toEqual(['Chalet Aran', 'Hotel Tuca'])
    await vi.advanceTimersByTimeAsync(6100)
    await flushPromises()
  } finally {
    vi.useRealTimers()
  }
  expect(await stays()).toEqual(['Chalet Aran'])
  expect(text()).not.toContain('Hotel Tuca')
  expect(document.querySelector('.undo-toast')).toBeNull()
})

it('a second removal commits the first, and leaving the page commits a pending one', async () => {
  const seed = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann', days: ['2026-12-05', '2026-12-06', '2026-12-07'] }])
  const tripId = await seedTrip(seed, { start: '2026-12-05', end: '2026-12-07', on: true })
  await seed.ownerStore.addStays(tripId, [
    { name: 'Hotel Tuca', url: null, price: 60, why: null },
    { name: 'Chalet Aran', url: null, price: 45, why: null },
  ])
  await seed.ownerStore.offerCar(tripId, 3, '')
  await openApp('ann')
  await click(tab(/Trips/))
  const crew = async () => (await storeFor('ann').loadCrew(seed.crewId)).trips[0]

  await click(buttonNamedLabel('Remove Hotel Tuca'))
  await click(buttonNamedLabel('Remove Chalet Aran'))
  expect((await crew())?.stays.map((s) => s.name)).toEqual(['Chalet Aran'])

  await click(buttonNamedLabel('Remove Ann car'))
  expect(document.querySelector('.undo-toast')?.textContent).toContain('Car removed.')
  expect((await crew())?.cars).toHaveLength(1)
  window.dispatchEvent(new Event('pagehide'))
  await flushPromises()
  expect((await crew())?.cars).toHaveLength(0)
  expect((await crew())?.stays).toHaveLength(0)
})

it('the profile dialog labels the name field and saves with one wording; owners get a Remove text button for members', async () => {
  await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann' }, { id: 'ben', name: 'Ben' }])
  await openApp('ann')
  await click(document.querySelector('button[aria-label="Your profile: Ann"].me-button'))
  const dialog = document.querySelector('dialog.account') as HTMLElement
  const input = dialog.querySelector('input.name-input') as HTMLInputElement
  expect(document.querySelector(`label[for="${input.id}"]`)?.textContent).toBe('Your name')
  expect(buttonNamed('Save')?.textContent?.trim()).toBe('Save')
  expect(text()).not.toContain('Save profile')
  const remove = document.querySelector('button[aria-label="Remove Ben from the crew"]')
  expect(remove?.textContent?.trim()).toBe('Remove')
})

it('the Mark days sheet toggles future days with a tap, saves them, and disables the past', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann', days: ['2026-12-05'] },
    { id: 'ben', name: 'Ben', days: ['2026-12-05', '2026-12-06'] },
  ])
  await openApp('ann')
  await click(buttonNamed('Mark days'))
  const day = (d: string) => document.querySelector<HTMLButtonElement>(`.mark-day[data-day="${d}"]`) as HTMLButtonElement
  expect(document.querySelector('.mark-sheet')?.hasAttribute('open')).toBe(true)

  expect(day('2026-12-05').getAttribute('aria-label')).toBe('Saturday 5 December, free, 1 other free')
  expect(day('2026-12-06').getAttribute('aria-label')).toBe('Sunday 6 December, Constitution Day (Spain), not marked, 1 other free')
  expect(day('2026-12-02').disabled).toBe(true)

  await click(day('2026-12-06'))
  expect(day('2026-12-06').getAttribute('aria-pressed')).toBe('true')
  expect((await storeFor('ann').profile())?.days).toEqual(['2026-12-05', '2026-12-06'])

  await click(day('2026-12-06'))
  expect(day('2026-12-06').getAttribute('aria-pressed')).toBe('false')
  expect((await storeFor('ann').profile())?.days).toEqual(['2026-12-05'])

  await click(buttonNamed('Done'))
  expect(document.querySelector('.mark-sheet')?.hasAttribute('open')).toBe(false)
  vi.useRealTimers()
})

it('Mark days shortcuts mark and clear weekends, holidays and a month, and Clear all offers Undo, leaving the past alone', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann', days: ['2026-12-01', '2026-12-05'] }])
  await openApp('ann')
  await click(buttonNamed('Mark days'))
  const saved = async () => (await storeFor('ann').profile())?.days ?? []
  const pressed = (b: Element | null | undefined) => b?.getAttribute('aria-pressed')

  await click(buttonNamed('All weekends'))
  const days = await saved()
  expect(days).toContain('2027-04-25')
  expect(days.filter((d) => d >= '2026-12-03' && d <= '2026-12-13')).toEqual(['2026-12-05', '2026-12-06', '2026-12-12', '2026-12-13'])
  expect(pressed(buttonNamed('All weekends'))).toBe('true')
  // Every weekend marked: the same button clears them, and the past day stays.
  await click(buttonNamed('All weekends'))
  expect(await saved()).toEqual(['2026-12-01'])

  await click(buttonNamed('Holidays'))
  expect(await saved()).toEqual(['2026-12-01', '2026-12-06', '2026-12-08', '2026-12-25', '2026-12-26', '2027-01-01', '2027-01-06', '2027-03-26', '2027-03-29'])

  const december = buttonNamedLabel('All of December 2026')
  await click(december)
  expect((await saved()).filter((d) => d.startsWith('2026-12'))).toHaveLength(30)
  expect(pressed(december)).toBe('true')
  await click(december)
  expect((await saved()).filter((d) => d.startsWith('2026-12'))).toEqual(['2026-12-01'])

  await click(buttonNamed('Clear all'))
  expect(await saved()).toEqual(['2026-12-01'])
  // The Undo toast shows inside the sheet, above the modal backdrop.
  expect(document.querySelector('.mark-sheet .undo-toast')?.textContent).toContain('Cleared 4 days.')
  await click(document.querySelector('.mark-sheet .undo-toast button'))
  expect(await saved()).toEqual(['2026-12-01', '2027-01-01', '2027-01-06', '2027-03-26', '2027-03-29'])
  expect(buttonNamed('Clear all')?.hasAttribute('disabled')).toBe(false)
  vi.useRealTimers()
})

const seedForecast = (days: Record<string, number>) => {
  const day = (d: string, snowCm: number) => ({ day: d, kind: 'snow', tMax: 1, tMin: -4, snowCm })
  const data = { baqueira: Object.fromEntries(Object.entries(days).map(([d, cm]) => [d, day(d, cm)])) }
  localStorage.setItem('snow-window:forecast', JSON.stringify({ at: Date.now(), ids: RESORTS.map((r) => r.id).sort().join(','), data }))
}

it('the board shows the trip companion from 16 days out: summary first, details on tap, Open trip goes to the card', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  seedForecast({ '2026-12-19': 5, '2026-12-20': 7 })
  const seed = await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann', days: ['2026-12-19'] },
    { id: 'ben', name: 'Ben', days: ['2026-12-19'] },
  ])
  const tripId = await seedTrip(seed, { start: '2026-12-19', end: '2026-12-20', on: true })
  await storeFor('ann').respond(tripId, 'yes')
  await storeFor('ann').offerCar(tripId, 3, '')
  await openApp('ann')

  // 16 days out: the companion, collapsed to a summary.
  const head = document.querySelector<HTMLButtonElement>('.companion-head')
  expect(head?.getAttribute('aria-expanded')).toBe('false')
  expect(head?.textContent).toContain('In 16 days')
  expect(head?.textContent).toContain('12 cm forecast')
  expect(head?.textContent).toContain('Driving, 3 seats free')
  expect(document.querySelector('.companion-body')).toBeNull()

  await click(head)
  expect(head?.getAttribute('aria-expanded')).toBe('true')
  const body = document.querySelector('.companion-body')?.textContent ?? ''
  expect(body).toContain('Ann')
  expect(body).toContain('No place booked yet')
  expect(body).toContain('Ann drives, 3 of 3 seats free')
  await click(head)
  expect(document.querySelector('.companion-body')).toBeNull()

  await click(head)
  await click(buttonNamed('Open trip'))
  expect(document.getElementById('panel-trips')).not.toBeNull()
  expect(document.activeElement?.closest(`[data-trip="${tripId}"]`)).not.toBeNull()
  vi.useRealTimers()
})

it('a next step does not hide the trip companion: both show while a trip is near', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  const seed = await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann', days: ['2026-12-19'] },
    { id: 'ben', name: 'Ben', days: ['2026-12-19'] },
  ])
  await seedTrip(seed, { start: '2026-12-19', end: '2026-12-20', on: true })
  // Ann suggests a second trip; Ben has not answered it, so his next-step strip asks him to.
  await seedTrip(seed, { start: '2027-01-09', end: '2027-01-10' })
  await openApp('ben')
  expect(document.querySelector('.trip-nudge')).not.toBeNull()
  expect(document.querySelector('.companion-head')?.textContent).toContain('In 16 days')
  expect(document.querySelector('.countdown:not(.companion)')).toBeNull()
  vi.useRealTimers()
})

it('17 days before the trip the board keeps the small countdown strip', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  const seed = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann' }])
  await seedTrip(seed, { start: '2026-12-20', end: '2026-12-21', on: true })
  await openApp('ann')
  expect(document.querySelector('.companion')).toBeNull()
  expect(document.querySelector('.countdown')?.textContent).toContain('In 17 days')
  vi.useRealTimers()
})

it('a tab left open overnight rolls over at midnight: the timeline, week and countdown agree on the new today', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date(2026, 11, 3, 23, 30))
  const seed = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann' }])
  await seedTrip(seed, { start: '2026-12-05', end: '2026-12-06', on: true })
  await openApp('ann')
  const timelineToday = () => document.querySelector('.today[data-day]')?.getAttribute('data-day')
  const countdown = () => document.querySelector('.countdown-head strong')?.textContent
  const firstWeekday = () => document.querySelector('.week .wd')?.textContent
  await click(tab(/Resorts/))
  await vi.dynamicImportSettled() // the Resorts tab is a lazy chunk
  await flushPromises()

  expect(timelineToday()).toBe('2026-12-03')
  expect(countdown()).toBe('In 2 days')
  expect(firstWeekday()).toBe('Th')

  await vi.advanceTimersByTimeAsync(31 * 60_000)
  await flushPromises()
  expect(timelineToday()).toBe('2026-12-04')
  expect(countdown()).toBe('Tomorrow')
  expect(firstWeekday()).toBe('Fr')

  // The timer re-arms: the next midnight rolls over too.
  await vi.advanceTimersByTimeAsync(24 * 3_600_000)
  await flushPromises()
  expect(timelineToday()).toBe('2026-12-05')
  expect(countdown()).toBe('On now (day 1 of 2)')
  vi.useRealTimers()
})

it('the Recap button shows once the crew has an ended on trip, not before', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 10, 12))
  const seed = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann' }])
  await seedTrip(seed, { start: '2026-12-19', end: '2026-12-20', on: true })
  await seedTrip(seed, { start: '2026-12-05', end: '2026-12-06' })
  await openApp('ann')
  await click(tab(/Trips/))
  expect(buttonNamed('Recap')).toBeUndefined()
  await seedTrip(seed, { start: '2026-12-01', end: '2026-12-02', on: true })
  closeApps()
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline')))) // closeApps lifts the offline stub
  await openApp('ann')
  await click(tab(/Trips/))
  expect(buttonNamed('Recap')).toBeDefined()
})

it('a member who ran an ended trip shows a badge, and the crew sheet switch hides it on this device', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 10, 12))
  const seed = await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann' },
    { id: 'ben', name: 'Ben' },
  ])
  await seedTrip(seed, { start: '2026-12-05', end: '2026-12-06', on: true })
  await seedTrip(seed, { start: '2026-12-19', end: '2026-12-20', on: true })
  await openApp('ann')
  const badges = () => [...document.querySelectorAll('.member-badge')]
  expect(badges().map((b) => b.getAttribute('aria-label'))).toEqual(['Organiser: suggested a trip that happened'])
  expect(document.querySelector('[role=row][aria-label="Ann"] .member-badge')).not.toBeNull()

  await click(document.querySelector('.crew-button'))
  const sw = document.querySelector<HTMLInputElement>('.crew-badges input')
  expect(sw?.checked).toBe(true)
  if (sw) {
    sw.checked = false
    sw.dispatchEvent(new Event('change'))
  }
  await flushPromises()
  expect(badges()).toHaveLength(0)
  expect(localStorage.getItem('snow-window:badges')).toBe('off')
  vi.useRealTimers()
})

it('resort cards show the crew verdicts from ended rated trips, and nothing for other resorts', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 10, 12))
  const seed = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann' }, { id: 'ben', name: 'Ben' }])
  const past = await seedTrip(seed, { start: '2026-12-05', end: '2026-12-06', on: true })
  await storeFor('ben').rateTrip(past, 5, 'Bluebird all day')
  await openApp('ann')
  await click(tab(/Resorts/))
  const memory = document.querySelector('[data-resort-memory="baqueira"]')
  expect(memory?.textContent).toContain('5')
  expect(memory?.textContent).toContain('1 trip')
  expect(memory?.textContent).toContain('Bluebird all day')
  expect(document.querySelectorAll('[data-resort-memory]')).toHaveLength(1)
})

it('the welcome card links to a "What we store" sheet that lists the data and how to delete it', async () => {
  await openApp('ann')
  const link = buttonNamed('What we store')
  expect(link).toBeTruthy()
  const sheet = document.querySelector<HTMLDialogElement>('dialog.notice')
  expect(sheet?.open).toBe(false)
  await click(link)
  expect(sheet?.open).toBe(true)
  expect(sheet?.textContent).toMatch(/Supabase/)
  expect(sheet?.textContent).toMatch(/Leave crew/)
})

it('a failed refresh shows when the board was last updated, and the next good one clears it', async () => {
  await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann' }])
  await openApp('ann')
  const chip = () => document.querySelector('.stale')?.textContent?.trim() ?? ''
  expect(chip()).toBe('')
  const failing = vi.spyOn(LocalStore.prototype, 'loadCrew').mockRejectedValueOnce(new Error('no signal'))
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  expect(chip()).toMatch(/^Offline · last updated \d{1,2}[:.]\d{2}/)
  expect(document.querySelector('.stale')?.getAttribute('aria-live')).toBe('polite')
  failing.mockRestore()
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  expect(chip()).toBe('')
})

it('the suggest step offers the top window as a draft: the form opens with its dates and resort', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann', days: ['2026-12-12', '2026-12-13'] },
    { id: 'ben', name: 'Ben', days: ['2026-12-12', '2026-12-13'] },
  ])
  await openApp('ann')
  const strip = document.querySelector('.trip-nudge')
  expect(strip?.textContent).toContain('All 2 of us are free Sat 12 Dec – Sun 13 Dec')
  await click(buttonNamed('Use this draft'))
  expect(document.querySelector('.composer .pick-row')?.textContent).toContain('Sat 12 Dec – Sun 13 Dec')
  expect(document.querySelector('.resort-chips .chip.on')?.textContent?.trim()).toBe(RESORTS[0]?.name)
  vi.useRealTimers()
})

it('with no shared days the board offers no draft', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 3, 12))
  await seedCrew('Pyrenees gang', [
    { id: 'ann', name: 'Ann', days: ['2026-12-12'] },
    { id: 'ben', name: 'Ben', days: ['2026-12-20'] },
  ])
  await openApp('ann')
  expect(buttonNamed('Use this draft')).toBeUndefined()
  await click(tab(/Windows/))
  expect(buttonNamed('Copy for WhatsApp')).toBeUndefined()
  vi.useRealTimers()
})

it('a fresh device opening an invite is asked if it was in the crew before; the saved account lands in the crew', async () => {
  const seed = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann' }])
  await seed.ownerStore.saveAccount('ann@example.com')
  localStorage.removeItem('snow-window:local:me')
  location.hash = `#join=${seed.code}`
  await openApp('fresh')
  expect(text()).toContain('Were you in this crew before?')
  expect(document.querySelector('input.name-input')).toBeNull()

  await click(buttonNamed('Sign in with my saved account'))
  await typeInto(document.querySelector('dialog.account input[type=email]'), 'ann@example.com')
  await click(document.querySelector('dialog.account form button.primary'))
  expect(text()).not.toContain('Were you in this crew before?')
  expect(text()).toContain('Welcome back to Pyrenees gang.')
  expect(document.querySelector('.row.editable')).not.toBeNull()
})

it('an invite kept across a sign-in redirect is picked up on return, with no code in the link', async () => {
  const seed = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann' }])
  localStorage.setItem('snow-window:pending-invite', seed.code)
  await openApp('ann')
  expect(text()).toContain("You're already in Pyrenees gang.")
  expect(localStorage.getItem('snow-window:pending-invite')).toBeNull()
})

it('"Join as new" opens the usual join form', async () => {
  const seed = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann' }])
  location.hash = `#join=${seed.code}`
  await openApp('fresh')
  await click(buttonNamed('Join as new'))
  expect(text()).not.toContain('Were you in this crew before?')
  expect(document.querySelector('input.name-input')).not.toBeNull()
  expect(buttonNamed('Join the crew')).toBeTruthy()
})

it('a poll that fails with not_signed_in offers "Sign in again", which starts again without a reload', async () => {
  await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann' }])
  await openApp('ann')
  expect(buttonNamed('Sign in again')).toBeUndefined()
  const failing = vi.spyOn(LocalStore.prototype, 'loadCrew').mockRejectedValue(storeError('not_signed_in'))
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  expect(buttonNamed('Sign in again')).toBeTruthy()

  failing.mockRestore()
  await click(buttonNamed('Sign in again'))
  expect(buttonNamed('Sign in again')).toBeUndefined()
  expect(document.querySelector('.row.editable')).not.toBeNull()
})

it('shows what changed since the last visit, once, and can be dismissed', async () => {
  const days = ['2027-01-10', '2027-01-11']
  const seed = await seedCrew('Pyrenees gang', [{ id: 'ann', name: 'Ann', days }, { id: 'ben', name: 'Ben' }])
  const line = () => document.querySelector('.since')

  await openApp('ann') // first visit: nothing to compare with
  expect(line()).toBeNull()
  closeApps()
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))

  await openApp('ann') // back with nothing new
  expect(line()).toBeNull()
  closeApps()
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))

  await storeFor('ben').changeDays(days, [])
  await storeFor('ben').createTrip(seed.crewId, { resortId: 'baqueira', title: 'Powder run', note: '', start: '2027-01-10', end: '2027-01-11' })
  await openApp('ann')
  expect(line()?.textContent).toContain('Since your last visit: Ben marked days, 1 new trip')
  await click(buttonNamedLabel('Dismiss'))
  expect(line()).toBeNull()
})
