-- app_snow_window: a shared packing list on trips that are on (day trips too).
-- Any member adds items and ticks what they have; the adder or the proposer
-- removes. Limits mirror src/lib/rules.ts.

create table app_snow_window.checklist_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references app_snow_window.trips (id) on delete cascade,
  added_by uuid not null references auth.users (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 40),
  created_at timestamptz not null default now()
);
create unique index checklist_items_text_idx on app_snow_window.checklist_items (trip_id, lower(text));

create table app_snow_window.checklist_ticks (
  item_id uuid not null references app_snow_window.checklist_items (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (item_id, user_id)
);

alter table app_snow_window.checklist_items enable row level security;
alter table app_snow_window.checklist_ticks enable row level security;
create policy checklist_items_read on app_snow_window.checklist_items for select to authenticated
  using (exists (select 1 from app_snow_window.trips t
                  where t.id = trip_id and app_snow_window.is_member(t.crew_id)));
create policy checklist_ticks_read on app_snow_window.checklist_ticks for select to authenticated
  using (exists (select 1 from app_snow_window.checklist_items i join app_snow_window.trips t on t.id = i.trip_id
                  where i.id = item_id and app_snow_window.is_member(t.crew_id)));
grant select on app_snow_window.checklist_items, app_snow_window.checklist_ticks to authenticated;

-- A leaver's ticks go with them; the items they added stay.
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
            from app_snow_window.checklist_items i where i.trip_id = t.id), '[]'::jsonb)
      ) order by t.created_at desc)
        from app_snow_window.trips t where t.crew_id = p_crew), '[]'::jsonb));
end;
$$;

-- Adds items in the given order; text is trimmed and whitespace collapsed.
create function app_snow_window.add_checklist_items(p_trip uuid, p_items text[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_clean text[];
begin
  perform app_snow_window.require_car_trip(p_trip);
  perform 1 from app_snow_window.trips where id = p_trip for update;
  if p_items is null or cardinality(p_items) = 0 then
    raise exception 'bad_item' using errcode = 'P0001';
  end if;
  select array_agg(btrim(regexp_replace(x, '\s+', ' ', 'g')) order by i) into v_clean
    from unnest(p_items) with ordinality as u (x, i);
  if exists (select 1 from unnest(v_clean) c where c is null or c = '' or char_length(c) > 40) then
    raise exception 'bad_item' using errcode = 'P0001';
  end if;
  if (select count(*) from app_snow_window.checklist_items where trip_id = p_trip)
     + cardinality(v_clean) > 30 then
    raise exception 'checklist_full' using errcode = 'P0001';
  end if;
  if (select count(distinct lower(c)) from unnest(v_clean) c) < cardinality(v_clean)
     or exists (select 1 from app_snow_window.checklist_items i
                 where i.trip_id = p_trip and lower(i.text) = any (select lower(c) from unnest(v_clean) c)) then
    raise exception 'item_exists' using errcode = 'P0001';
  end if;
  -- created_at keeps the given order (one statement shares one now()).
  insert into app_snow_window.checklist_items (trip_id, added_by, text, created_at)
  select p_trip, app_snow_window.me(), c, now() + make_interval(secs => i / 1e6)
    from unnest(v_clean) with ordinality as x (c, i);
end;
$$;

-- The person who added an item, or the trip's proposer, can take it off.
create function app_snow_window.remove_checklist_item(p_item uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_item app_snow_window.checklist_items;
  v_trip app_snow_window.trips;
begin
  select * into v_item from app_snow_window.checklist_items where id = p_item;
  v_trip := app_snow_window.require_car_trip(v_item.trip_id);
  if app_snow_window.me() not in (v_item.added_by, v_trip.proposer_id) then
    raise exception 'not_your_item' using errcode = 'P0001';
  end if;
  delete from app_snow_window.checklist_items where id = p_item;
end;
$$;

-- Idempotent: ticking twice or unticking an untouched item is not an error.
create function app_snow_window.tick_checklist_item(p_item uuid, p_have boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform app_snow_window.require_car_trip((select trip_id from app_snow_window.checklist_items where id = p_item));
  if p_have then
    insert into app_snow_window.checklist_ticks (item_id, user_id)
    values (p_item, app_snow_window.me()) on conflict do nothing;
  else
    delete from app_snow_window.checklist_ticks where item_id = p_item and user_id = app_snow_window.me();
  end if;
end;
$$;

grant execute on function
  app_snow_window.add_checklist_items(uuid, text[]),
  app_snow_window.remove_checklist_item(uuid),
  app_snow_window.tick_checklist_item(uuid, boolean)
to authenticated;

select platform.gate_tables('snow_window');
