import type { SupabaseClient } from '@supabase/supabase-js'
import type { Area } from '../config/resorts'
import type { Day } from './dates'
import type { Person } from './overlap'
import { cleanAlbumUrl, cleanChecklistItem, cleanDays, cleanEmoji, cleanName, cleanStars, cleanVerdictLine } from './rules'
import { type Crew, type CrewBoard, type CrewPreview, type CrewStore, cleanCrewName, ERROR_COPY, type Session, storeError } from './store'
import { type Answer, cleanBudget, cleanCar, cleanDraft, cleanStay, type StayDraft, type TripDraft, type TripStatus } from './trips'

const APP = 'snow_window'

type Failure = { message: string; code?: string }

/**
 * Supabase errors in our words. Codes confirmed against the installed packages:
 * auth-js `over_request_rate_limit` / `over_anonymous_sign_in_rate_limit` (HTTP 429),
 * PostgREST 401 with `PGRST301` / `PGRST303` / "JWT expired" for a dead token, auth-js `bad_jwt`, `session_not_found`.
 */
export function explain(error: Failure, status?: number): Error {
  const { code = '', message } = error
  if (status === 429 || /over_(anonymous_sign_in_|request_)?rate_limit/.test(code) || /rate limit/i.test(message))
    return storeError('guest_limit')
  if (
    status === 401 ||
    ['PGRST301', 'PGRST303', 'bad_jwt', 'session_not_found', 'refresh_token_not_found'].includes(code) ||
    /jwt expired/i.test(message)
  )
    return storeError('not_signed_in')
  return storeError(code && code in ERROR_COPY ? code : message)
}

/** The sandbox's per-app roles in the access token (custom access token hook). */
function appsClaim(token: string): Record<string, string> {
  const part = (token.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/')
  try {
    return (JSON.parse(atob(part)) as { apps?: Record<string, string> }).apps ?? {}
  } catch {
    return {}
  }
}

/**
 * Crews in the Supabase sandbox (schema app_snow_window). Spec: docs/spec/auth-and-crews.md.
 * The first visit signs in anonymously; the sandbox adds the app membership from `data.app`.
 */
export class SupabaseStore implements CrewStore {
  readonly kind = 'shared'
  constructor(
    private readonly client: SupabaseClient,
    /** Where email links land: this page, without its hash. */
    private readonly redirectTo: string,
  ) {}

  private async call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error, status } = await this.client.schema('app_snow_window').rpc(fn, args)
    if (error) throw explain(error, status)
    return data as T
  }

  async session(): Promise<Session> {
    let { data } = await this.client.auth.getSession()
    if (!data.session) {
      const res = await this.client.auth.signInAnonymously({ options: { data: { app: APP } } })
      if (res.error) throw explain(res.error, res.error.status)
      data = { session: res.data.session }
    }
    let session = data.session
    // A saved account signing in for the first time may not be in the app yet.
    if (session && !appsClaim(session.access_token)[APP]) {
      const join = await this.client.schema('platform').rpc('join_app', { slug: APP })
      if (join.error) throw explain(join.error, join.status)
      const refreshed = await this.client.auth.refreshSession()
      if (refreshed.error) throw explain(refreshed.error, refreshed.error.status)
      session = refreshed.data.session
    }
    if (!session) throw storeError('not_signed_in')
    const user = session.user
    return { userId: user.id, guest: Boolean(user.is_anonymous), email: user.email ?? null }
  }

  async saveAccount(email: string) {
    const { error } = await this.client.auth.updateUser({ email: email.trim() }, { emailRedirectTo: this.redirectTo })
    if (error) throw storeError(error.message)
  }
  async signIn(email: string) {
    const { error } = await this.client.auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: this.redirectTo },
    })
    if (error) throw storeError(error.message)
  }
  async google(mode: 'save' | 'signin') {
    const options = { redirectTo: this.redirectTo }
    const { error } =
      mode === 'save'
        ? await this.client.auth.linkIdentity({ provider: 'google', options })
        : await this.client.auth.signInWithOAuth({ provider: 'google', options })
    if (error) throw storeError(error.code && error.code in ERROR_COPY ? error.code : error.message)
  }
  async signOut() {
    const { error } = await this.client.auth.signOut()
    if (error) throw storeError(error.message)
  }

  profile = () => this.call<Person | null>('get_profile')
  saveProfile = (name: string, emoji: string) =>
    this.call<void>('save_profile', { p_name: cleanName(name), p_emoji: cleanEmoji(emoji) })
  changeDays = (add: Day[], remove: Day[]) => this.call<Day[]>('change_days', { p_add: cleanDays(add), p_remove: [...new Set(remove)] })

  setHomeCity = (city: string | null) => this.call<void>('set_home_city', { p_city: city })

  crews = () => this.call<Crew[]>('my_crews')
  createCrew = (name: string) => this.call<string>('create_crew', { p_name: cleanCrewName(name) })
  preview = (code: string) => this.call<CrewPreview | null>('crew_preview', { p_code: code })
  joinCrew = (code: string) => this.call<string>('join_crew', { p_code: code })
  renameCrew = (crewId: string, name: string) =>
    this.call<void>('rename_crew', { p_crew: crewId, p_name: cleanCrewName(name) })
  resetInvite = (crewId: string) => this.call<string>('reset_invite', { p_crew: crewId })
  removeMember = (crewId: string, userId: string) => this.call<void>('remove_member', { p_crew: crewId, p_user: userId })
  leaveCrew = (crewId: string) => this.call<void>('leave_crew', { p_crew: crewId })

  setCrewRegions = (crewId: string, regions: Area[]) =>
    this.call<void>('set_crew_regions', { p_crew: crewId, p_regions: regions })

  loadCrew = (crewId: string) => this.call<CrewBoard>('get_crew', { p_crew: crewId })
  createTrip(crewId: string, draft: TripDraft) {
    const d = cleanDraft(draft)
    return this.call<string>('create_trip', {
      p_crew: crewId,
      p_resort: d.resortId,
      p_start: d.start,
      p_end: d.end,
      p_title: d.title,
      p_note: d.note,
    })
  }
  respond = (tripId: string, answer: Answer) => this.call<void>('respond', { p_trip: tripId, p_answer: answer })
  setTripStatus = (tripId: string, status: TripStatus) =>
    this.call<void>('set_trip_status', { p_trip: tripId, p_status: status })

  setStayPrefs = (tripId: string, budget: number | null, driving: boolean | null) =>
    this.call<void>('set_stay_prefs', { p_trip: tripId, p_budget: cleanBudget(budget), p_driving: driving })
  addStays = (tripId: string, stays: StayDraft[]) =>
    this.call<void>('add_stays', { p_trip: tripId, p_stays: stays.map(cleanStay) })
  removeStay = (stayId: string) => this.call<void>('remove_stay', { p_stay: stayId })
  voteStay = (stayId: string, vote: boolean) => this.call<void>('vote_stay', { p_stay: stayId, p_vote: vote })
  bookStay = (tripId: string, stayId: string | null) => this.call<void>('book_stay', { p_trip: tripId, p_stay: stayId })

  offerCar(tripId: string, seats: number, note: string) {
    const c = cleanCar(seats, note)
    return this.call<string>('offer_car', { p_trip: tripId, p_seats: c.seats, p_note: c.note })
  }
  removeCar = (carId: string) => this.call<void>('remove_car', { p_car: carId })
  claimSeat = (carId: string) => this.call<void>('claim_seat', { p_car: carId })
  leaveSeat = (carId: string) => this.call<void>('leave_seat', { p_car: carId })

  addChecklistItems = (tripId: string, items: string[]) =>
    this.call<void>('add_checklist_items', { p_trip: tripId, p_items: items.map(cleanChecklistItem) })
  removeChecklistItem = (itemId: string) => this.call<void>('remove_checklist_item', { p_item: itemId })
  tickChecklistItem = (itemId: string, have: boolean) => this.call<void>('tick_checklist_item', { p_item: itemId, p_have: have })
  rateTrip = (tripId: string, stars: number, line: string) =>
    this.call<void>('rate_trip', { p_trip: tripId, p_stars: cleanStars(stars), p_line: cleanVerdictLine(line) })
  setTripAlbum = (tripId: string, url: string | null) => this.call<void>('set_trip_album', { p_trip: tripId, p_url: cleanAlbumUrl(url) })
}
