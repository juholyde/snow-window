# RPC input audit, 2026-12-05 (t72)

Every `app_snow_window` function, its parameters, and what refuses a bad value. Taken from the final definitions after all migrations up to `20261205120000` (loaded into PGlite and read from `pg_proc`), with each suspected gap tried against PGlite.

**Result:** the inputs are guarded. Every table grants `authenticated` `SELECT` only (direct `insert`, `update` and `delete` are refused), so all writes go through these functions. What a function doesn't check itself, a table `CHECK` or `NOT NULL` constraint refuses. Ids a caller must not choose (`added_by`, `user_id`, `proposer_id`, `driver_id`) always come from `me()`. One real gap was found: invisible and control characters in short text (filed as a task). The rest are noted below as safe, with the reason.

"Table" means a table constraint refuses the value; the caller then gets the raw Postgres message instead of a stable code. That only happens to a hand-made API call, because the app cleans every value first (`src/lib/rules.ts`, `src/lib/trips.ts`).

## Functions the app calls

| Function | Parameters | Checked by |
|---|---|---|
| `save_profile` | name, emoji | trim + collapse spaces; table: name 1-24 chars, emoji 1-16 chars, not null |
| `get_profile`, `my_crews` | none | the caller only (`me()`) |
| `change_days` | add, remove (date[]) | `bad_days` on null, a null element, or over 366; `day_outside_season` on an added day; `no_profile` |
| `set_days` (old apps) | days (date[]) | `bad_days` on null or a null element; `day_outside_season`; `no_profile` |
| `set_home_city` | city | `bad_city` unless `^[a-z0-9-]{1,40}$` or null; table same |
| `create_crew` | name | `no_profile`; `too_many_crews` (10 owned, 20 joined); trim + collapse; table: 1-40 chars |
| `rename_crew` | crew, name | `not_owner`; table: 1-40 chars |
| `crew_preview` | invite code (uuid) | null for an unknown code; a uuid v4 code can't be guessed |
| `join_crew` | invite code | `no_profile`, `bad_invite`, `crew_full` (20, crew row locked), `too_many_crews` |
| `reset_invite` | crew | `not_owner` |
| `remove_member` | crew, user | `not_owner`; `use_leave` for yourself |
| `leave_crew` | crew | `not_member` |
| `set_crew_regions` | crew, regions[] | `not_member`; `bad_regions` on null, empty, null element or unknown area; deduped and ordered; table same |
| `get_crew` | crew | `not_member` |
| `create_trip` | crew, resort, start, end, title, note | `not_member`; `trips_full` (40, crew row locked); table: resort in the list, season, end ≥ start, at most 14 days, title ≤ 60, note ≤ 500 |
| `respond` | trip, answer | `not_member`, `trip_closed`; table: answer yes/maybe/no, not null |
| `set_trip_status` | trip, status | `not_your_trip` (proposer only); table: open/on/cancelled |
| `set_stay_prefs` | trip, budget, driving | `require_stay_trip`; table: budget 0-9999 |
| `add_stays` | trip, stays (jsonb) | `require_stay_trip`; `stays_full` (8, trip row locked); table: name 1-80, url `^https://\S+$` ≤ 500, price 0-9999.99, why ≤ 300 |
| `remove_stay` | stay | `require_stay_trip`; `not_your_stay` (adder or proposer) |
| `vote_stay` | stay, vote | `require_stay_trip`; a null vote counts as no |
| `book_stay` | trip, stay | `require_stay_trip`; `not_member` if the stay is on another trip; null clears |
| `offer_car` | trip, seats, note | `require_car_trip`; `bad_seats` (1-8); `car_exists`; table: note ≤ 80 |
| `remove_car` | car | `require_car_trip`; `not_your_car` (driver or proposer) |
| `claim_seat` | car | `require_car_trip`; `own_car`, `car_full` (car row locked); idempotent |
| `leave_seat` | car | `require_car_trip` |
| `add_checklist_items` | trip, items[] | `require_car_trip`; `bad_item` on null, empty, blank or over 40 chars; `checklist_full` (30, trip row locked); `item_exists` (case-insensitive) |
| `remove_checklist_item` | item | `require_car_trip`; `not_your_item` |
| `tick_checklist_item` | item, have | `require_car_trip`; a null `have` counts as no |
| `rate_trip` | trip, stars, line | `require_ended_trip`; `bad_stars` (1-5, not null); `bad_line` (over 80 after trim + collapse) |
| `set_trip_album` | trip, url | `require_ended_trip`; `bad_album` unless `^https://\S+$` ≤ 500; blank clears |

## Helpers

| Function | Granted to | Notes |
|---|---|---|
| `me()` | authenticated | `not_signed_in` without a user; row policies call it |
| `is_member(crew)`, `shares_crew(user)` | authenticated | answer only about the caller's own memberships; row policies call them |
| `require_member`, `require_owner`, `require_profile`, `require_stay_trip`, `require_car_trip`, `require_ended_trip`, `drop_member` | nobody (security-definer callers only) | `drop_member` has no caller check of its own, which is why it stays closed |

## The gap

**Invisible and control characters pass in short text.** `btrim` and `\s` miss zero-width spaces (U+200B), bidi overrides (U+202E) and control characters (U+0007). Accepted on PGlite:

- a profile name made only of zero-width spaces, which shows as a blank person;
- `Ann` + U+202E + `nhoj`, which displays reversed and can make one member look like another;
- a crew name of one zero-width space.

The same goes for trip titles, stay names, car notes, packing items and verdict lines. Crews are invite-only friends, so it's low risk, but a name is how members tell each other apart.

**Fixed in t80** (`20261205180000_app_snow_window__plain_text.sql`): a `bad_text_*` check on every short-text column refuses these characters, and the app strips them before saving. Joiners and variation selectors stay allowed inside text, since emoji are built from them, but text made only of them is refused.

## Noted as safe

- **`add_stays` takes jsonb with only a count check** (the scout's concern). Every field still meets a table constraint: a scalar, a non-object element, a non-numeric price or a blank name are all refused. Extra keys are ignored, and `trip_id` and `added_by` are set by the function. The only cost is raw Postgres messages instead of a `bad_stay` code, and a null array is a silent no-op; the app never sends either.
- **Emoji is any text up to 16 characters.** The app's picker only offers emoji. A hand-made call can store `ADMIN`, which Vue renders as escaped text in a person's own avatar slot.
- **A trip can start in the past**, as long as it's inside the season. Its proposer can mark it on and the crew can rate it straight away. It only touches their own crew, and logging a trip after the fact may even be wanted.
- **Unbounded `text[]` inputs** (`add_checklist_items`, `set_crew_regions`) are cut by the request-size limit and statement timeout before they could matter, and every count limit is checked inside a row lock.
- **Links** (`stays.url`, `trips.album_url`) must start with `https://`, so `javascript:` can't get in, and Vue escapes them in `href`.
