#!/usr/bin/env bash
# Read-only usage counts from the live sandbox. Prints aggregate numbers only:
# no names, emails, ids, titles or notes ever leave the database.
# Needs the Supabase CLI and a one-time link (writes supabase/.temp, gitignored):
#   supabase link --project-ref nodpzopicnfevgmhaaot --workdir .
set -euo pipefail
cd "$(dirname "$0")/.."

read -r -d '' SQL <<'SQL' || true
select
  (select count(*) from app_snow_window.crews) as crews,
  (select count(*) from app_snow_window.profiles
    where cardinality(days) > 0) as members_with_days,
  (select count(*) from app_snow_window.trips) as trips,
  (select count(*) from app_snow_window.trips where status = 'on') as trips_on,
  (select count(*) from app_snow_window.trips t
    where t.status = 'on'
      and exists (select 1 from app_snow_window.crew_members m where m.crew_id = t.crew_id)
      and not exists (
        select 1 from app_snow_window.crew_members m
        where m.crew_id = t.crew_id
          and not exists (
            select 1 from app_snow_window.responses r
            where r.trip_id = t.id and r.user_id = m.user_id and r.answer = 'yes'))
  ) as trips_on_all_going
SQL

exec supabase db query --read-only --remote --workdir . "$SQL"
