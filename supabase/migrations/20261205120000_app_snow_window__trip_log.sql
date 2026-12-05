-- app_snow_window: a trip log once a trip that was on has ended.
-- Each member gives the snow 1-5 stars and a line of up to 80 characters;
-- any member pastes one album link for the crew's photos. Limits mirror
-- src/lib/rules.ts. A trip counts as over from its last day (server date,
-- UTC): the app asks from the day after, so the two never disagree in Spain.

alter table app_snow_window.trips
  add column album_url text check (album_url ~ '^https://\S+$' and char_length(album_url) <= 500);

create table app_snow_window.trip_logs (
  trip_id uuid not null references app_snow_window.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  line text check (char_length(line) between 1 and 80),
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

alter table app_snow_window.trip_logs enable row level security;
create policy trip_logs_read on app_snow_window.trip_logs for select to authenticated
  using (exists (select 1 from app_snow_window.trips t
                  where t.id = trip_id and app_snow_window.is_member(t.crew_id)));
grant select on app_snow_window.trip_logs to authenticated;

create function app_snow_window.require_ended_trip(p_trip uuid)
returns app_snow_window.trips
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_trip app_snow_window.trips;
begin
  select * into v_trip from app_snow_window.trips where id = p_trip;
  if v_trip.id is null or not app_snow_window.is_member(v_trip.crew_id) then
    raise exception 'not_member' using errcode = 'P0001';
  end if;
  if v_trip.status <> 'on' or v_trip.end_date > current_date then
    raise exception 'trip_not_over' using errcode = 'P0001';
  end if;
  return v_trip;
end;
$$;

-- A leaver's verdicts go with them, like their ticks; an album link they pasted stays.
create or replace function app_snow_window.drop_member(p_crew uuid, p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from app_snow_window.crew_members where crew_id = p_crew and user_id = p_user;
  delete from app_snow_window.trips where crew_id = p_crew and proposer_id = p_user;
  delete from app_snow_window.responses r using app_snow_window.trips t
   where r.trip_id = t.id and t.crew_id = p_crew and r.user_id = p_user;
  delete from app_snow_window.stay_votes v using app_snow_window.stays s, app_snow_window.trips t
   where v.stay_id = s.id and s.trip_id = t.id and t.crew_id = p_crew and v.user_id = p_user;
  delete from app_snow_window.car_seats x using app_snow_window.cars c, app_snow_window.trips t
   where x.car_id = c.id and c.trip_id = t.id and t.crew_id = p_crew and x.user_id = p_user;
  delete from app_snow_window.cars c using app_snow_window.trips t
   where c.trip_id = t.id and t.crew_id = p_crew and c.driver_id = p_user;
  delete from app_snow_window.checklist_ticks k using app_snow_window.checklist_items i, app_snow_window.trips t
   where k.item_id = i.id and i.trip_id = t.id and t.crew_id = p_crew and k.user_id = p_user;
  delete from app_snow_window.trip_logs l using app_snow_window.trips t
   where l.trip_id = t.id and t.crew_id = p_crew and l.user_id = p_user;
  if not exists (select 1 from app_snow_window.crew_members where crew_id = p_crew) then
    delete from app_snow_window.crews where id = p_crew;
  else
    update app_snow_window.crews c
       set owner_id = (select m.user_id from app_snow_window.crew_members m
                        where m.crew_id = p_crew order by m.joined_at, m.user_id limit 1)
     where c.id = p_crew and (c.owner_id is null or c.owner_id = p_user);
  end if;
end;
$$;

create or replace function app_snow_window.get_crew(p_crew uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform app_snow_window.require_member(p_crew);
  return jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.user_id, 'name', p.name, 'emoji', p.emoji,
                                          'days', to_jsonb(p.days), 'homeCity', p.home_city) order by m.joined_at)
        from app_snow_window.crew_members m
        join app_snow_window.profiles p on p.user_id = m.user_id
       where m.crew_id = p_crew), '[]'::jsonb),
    'trips', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'proposerId', t.proposer_id, 'resortId', t.resort_id,
        'start', t.start_date, 'end', t.end_date, 'title', t.title, 'note', t.note,
        'status', t.status, 'createdAt', t.created_at,
        'stayBudget', t.stay_budget, 'driving', t.driving, 'bookedStay', t.booked_stay,
        'albumUrl', t.album_url,
        'responses', coalesce((select jsonb_object_agg(r.user_id, r.answer)
                                 from app_snow_window.responses r where r.trip_id = t.id), '{}'::jsonb),
        'stays', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', s.id, 'addedBy', s.added_by, 'name', s.name, 'url', s.url, 'price', s.price, 'why', s.why,
            'votes', coalesce((select jsonb_agg(v.user_id) from app_snow_window.stay_votes v
                                where v.stay_id = s.id), '[]'::jsonb)
          ) order by s.created_at, s.id)
            from app_snow_window.stays s where s.trip_id = t.id), '[]'::jsonb),
        'cars', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', c.id, 'driverId', c.driver_id, 'seats', c.seats, 'note', c.note,
            'riders', coalesce((select jsonb_agg(s.user_id order by s.claimed_at, s.user_id)
                                  from app_snow_window.car_seats s where s.car_id = c.id), '[]'::jsonb)
          ) order by c.created_at, c.id)
            from app_snow_window.cars c where c.trip_id = t.id), '[]'::jsonb),
        'checklist', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', i.id, 'addedBy', i.added_by, 'text', i.text,
            'have', coalesce((select jsonb_agg(k.user_id order by k.user_id)
                                from app_snow_window.checklist_ticks k where k.item_id = i.id), '[]'::jsonb)
          ) order by i.created_at, i.id)
            from app_snow_window.checklist_items i where i.trip_id = t.id), '[]'::jsonb),
        'log', coalesce((
          select jsonb_agg(jsonb_build_object('userId', l.user_id, 'stars', l.stars, 'line', l.line)
                           order by l.updated_at, l.user_id)
            from app_snow_window.trip_logs l where l.trip_id = t.id), '[]'::jsonb)
      ) order by t.created_at desc)
        from app_snow_window.trips t where t.crew_id = p_crew), '[]'::jsonb));
end;
$$;

-- My verdict on an ended trip; saving again replaces it. The line is trimmed
-- with whitespace collapsed, and an empty one is stored as none.
create function app_snow_window.rate_trip(p_trip uuid, p_stars int, p_line text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_line text := nullif(btrim(regexp_replace(coalesce(p_line, ''), '\s+', ' ', 'g')), '');
begin
  perform app_snow_window.require_ended_trip(p_trip);
  if p_stars is null or p_stars not between 1 and 5 then
    raise exception 'bad_stars' using errcode = 'P0001';
  end if;
  if char_length(v_line) > 80 then
    raise exception 'bad_line' using errcode = 'P0001';
  end if;
  insert into app_snow_window.trip_logs (trip_id, user_id, stars, line)
  values (p_trip, app_snow_window.me(), p_stars, v_line)
  on conflict (trip_id, user_id) do update set stars = excluded.stars, line = excluded.line, updated_at = now();
end;
$$;

-- One album link per trip, any member; null or blank clears it.
create function app_snow_window.set_trip_album(p_trip uuid, p_url text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
begin
  perform app_snow_window.require_ended_trip(p_trip);
  if v_url is not null and (v_url !~ '^https://\S+$' or char_length(v_url) > 500) then
    raise exception 'bad_album' using errcode = 'P0001';
  end if;
  update app_snow_window.trips set album_url = v_url where id = p_trip;
end;
$$;

revoke execute on function
  app_snow_window.require_ended_trip(uuid),
  app_snow_window.rate_trip(uuid, int, text),
  app_snow_window.set_trip_album(uuid, text)
from public;
grant execute on function
  app_snow_window.rate_trip(uuid, int, text),
  app_snow_window.set_trip_album(uuid, text)
to authenticated;

select platform.gate_tables('snow_window');
