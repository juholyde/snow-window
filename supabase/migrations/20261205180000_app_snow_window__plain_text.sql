-- t80: names and short text refuse invisible and control characters.
-- btrim and \s miss them, so a profile name of zero-width spaces showed as a blank person, and a
-- right-to-left override could make one member's name look like another's. The app strips these
-- before saving (src/lib/rules.ts); these checks catch hand-made API calls.
--
-- A check on each column covers every write path (add_stays takes jsonb, for one). The constraint
-- names all contain bad_text, so the raised message carries one stable code for the app.

-- False when the text holds a control character (tab and line breaks are fine), a zero-width space,
-- word joiner or BOM, or a bidi control; or when it is nothing but joiners and variation selectors.
-- Joiners (U+200C, U+200D) and variation selectors are allowed inside text: emoji are built from them.
create function app_snow_window.is_plain(p text) returns boolean
language sql immutable strict set search_path = '' as $$
  select p !~ '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\u061C\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]'
     and p !~ '^[\u200C\u200D\uFE00-\uFE0F]+$'
$$;

revoke execute on function app_snow_window.is_plain(text) from public;

alter table app_snow_window.profiles add constraint bad_text_name check (app_snow_window.is_plain(name));
alter table app_snow_window.profiles add constraint bad_text_emoji check (app_snow_window.is_plain(emoji));
alter table app_snow_window.crews add constraint bad_text_name check (app_snow_window.is_plain(name));
alter table app_snow_window.trips add constraint bad_text_title check (app_snow_window.is_plain(title));
alter table app_snow_window.trips add constraint bad_text_note check (app_snow_window.is_plain(note));
alter table app_snow_window.stays add constraint bad_text_name check (app_snow_window.is_plain(name));
alter table app_snow_window.stays add constraint bad_text_why check (app_snow_window.is_plain(why));
alter table app_snow_window.cars add constraint bad_text_note check (app_snow_window.is_plain(note));
alter table app_snow_window.checklist_items add constraint bad_text_text check (app_snow_window.is_plain(text));
alter table app_snow_window.trip_logs add constraint bad_text_line check (app_snow_window.is_plain(line));
