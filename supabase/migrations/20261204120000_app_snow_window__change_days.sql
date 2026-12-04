-- app_snow_window: merge free-day edits instead of overwriting them.
-- set_days replaced the whole list, so a phone and a laptop of one person
-- overwrote each other's days between 30 s polls, and a null wiped them all.
-- change_days applies only what this device changed, to the row as it is now
-- (the update re-reads the row once it holds its lock), and returns the result.
-- set_days stays for clients that still have the old app cached, but refuses null.

create or replace function app_snow_window.set_days(p_days date[])
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if p_days is null or array_position(p_days, null) is not null then
    raise exception 'bad_days' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(p_days) d where d < date '2026-12-01' or d > date '2027-04-30') then
    raise exception 'day_outside_season' using errcode = 'P0001';
  end if;
  update app_snow_window.profiles
     set days = coalesce((select array_agg(distinct d order by d) from unnest(p_days) d), '{}'),
         updated_at = now()
   where user_id = app_snow_window.me();
  if not found then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
end;
$$;

create function app_snow_window.change_days(p_add date[], p_remove date[])
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_days date[];
begin
  if p_add is null or p_remove is null
     or array_position(p_add, null) is not null or array_position(p_remove, null) is not null
     or cardinality(p_add) > 366 or cardinality(p_remove) > 366 then
    raise exception 'bad_days' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(p_add) d where d < date '2026-12-01' or d > date '2027-04-30') then
    raise exception 'day_outside_season' using errcode = 'P0001';
  end if;
  update app_snow_window.profiles p
     set days = coalesce((select array_agg(distinct d order by d) from unnest(p.days || p_add) d where d <> all (p_remove)), '{}'),
         updated_at = now()
   where p.user_id = app_snow_window.me()
  returning p.days into v_days;
  if not found then
    raise exception 'no_profile' using errcode = 'P0001';
  end if;
  return to_jsonb(v_days);
end;
$$;

revoke execute on function app_snow_window.change_days(date[], date[]) from public;
grant execute on function app_snow_window.change_days(date[], date[]) to authenticated;
