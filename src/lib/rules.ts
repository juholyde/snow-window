import { SEASON } from '../config/calendar'
import { type Day, isDay } from './dates'

/** Guardrails for a public board without sign-in. The migration enforces the same limits. */
export const MAX_PEOPLE = 20
export const MAX_CREW_NAME = 40
export const MAX_NAME = 24
export const MAX_EMOJI = 16

/** Control characters (not tab or line breaks), zero-width spaces, word joiners, BOM and bidi controls. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching control characters is the point; they get stripped.
const HIDDEN = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\u061C\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g
/** Joiners and variation selectors build emoji, but alone they show as nothing. */
const ONLY_JOINERS = /^(?:\u200C|\u200D|[\uFE00-\uFE0F])+$/

/**
 * Drops the characters people can't see, so a name can't be blank or display reversed.
 * The database refuses the same set (bad_text); stripping here means pasted text never hits that.
 */
export function plainText(text: string): string {
  const clean = text.replace(HIDDEN, '')
  return ONLY_JOINERS.test(clean.trim()) ? '' : clean
}

export function cleanName(name: string): string {
  const trimmed = plainText(name).trim().replace(/\s+/g, ' ')
  if (!trimmed) throw new Error('Name is required')
  if ([...trimmed].length > MAX_NAME) throw new Error(`Name is at most ${MAX_NAME} characters`)
  return trimmed
}

export function cleanEmoji(emoji: string): string {
  const trimmed = plainText(emoji).trim()
  if (!trimmed) throw new Error('Pick an emoji')
  if ([...trimmed].length > MAX_EMOJI) throw new Error('Pick a single emoji')
  return trimmed
}

/** Sorted, unique, inside the season; throws on anything else. */
export function cleanDays(days: readonly string[]): Day[] {
  for (const d of days) {
    if (!isDay(d)) throw new Error(`Not a date: ${d}`)
    if (d < SEASON.start || d > SEASON.end) throw new Error(`${d} is outside the season`)
  }
  return [...new Set(days)].sort()
}

export const MAX_CHECKLIST_ITEMS = 30
export const MAX_ITEM_TEXT = 40

export function cleanChecklistItem(text: string): string {
  const clean = plainText(text).trim().replace(/\s+/g, ' ')
  if (!clean || [...clean].length > MAX_ITEM_TEXT) throw new Error(`Name the item in up to ${MAX_ITEM_TEXT} characters`)
  return clean
}

export const MAX_VERDICT_LINE = 80
export const MAX_ALBUM_URL = 500

export function cleanStars(stars: number): number {
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new Error('Give the snow 1 to 5 stars')
  return stars
}

/** Trimmed, whitespace collapsed; empty means no line. */
export function cleanVerdictLine(line: string): string | null {
  const clean = plainText(line).trim().replace(/\s+/g, ' ')
  if ([...clean].length > MAX_VERDICT_LINE) throw new Error(`Keep it to ${MAX_VERDICT_LINE} characters`)
  return clean || null
}

/** An https link to the crew's photos; empty clears it. */
export function cleanAlbumUrl(url: string | null): string | null {
  const clean = url?.trim() || null
  if (clean && (!/^https:\/\/\S+$/.test(clean) || clean.length > MAX_ALBUM_URL)) throw new Error('The album link must start with https://')
  return clean
}
