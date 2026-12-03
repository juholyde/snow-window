-- app_snow_window: close the internal helpers to direct calls.
-- The init migration's `alter default privileges in schema ... revoke execute
-- on functions from public` did nothing: a schema-level default only adds to
-- the global defaults, so every function kept PUBLIC's execute. drop_member
-- has no caller check of its own, so any signed-in guest could remove anyone
-- from a crew over the API. From here on, each migration that creates a
-- function revokes execute from public on it by name.

-- Row-level policies call me() as the signed-in user, so it stays open to them by name.
grant execute on function app_snow_window.me() to authenticated;

-- Take PUBLIC off every function. The ones the app calls keep their grant to
-- authenticated by name; drop_member and the require_* helpers are left to
-- the security-definer functions that call them.
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app_snow_window'
  loop
    execute format('revoke execute on function %s from public', f);
  end loop;
end;
$$;
