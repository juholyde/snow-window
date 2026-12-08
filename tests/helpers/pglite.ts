import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const dir = new URL('../../supabase/migrations/', import.meta.url)

/** Every migration, oldest first. */
export const migrations = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(new URL(f, dir), 'utf8'))

// Just enough of Supabase auth and the sandbox platform for the migration to run.
export const stub = `
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated;
  grant execute on function auth.uid() to authenticated;
  create schema platform;
  create table platform.apps (slug text primary key, name text, join_mode text, allow_anonymous boolean, redirect_urls text[]);
  create function platform.gate_tables(slug text) returns void language sql as 'select';
`

/** A fresh in-memory Postgres with the stub and every migration applied. */
export async function bootDb(): Promise<PGlite> {
  const db = new PGlite()
  await db.exec(stub)
  for (const m of migrations) await db.exec(m)
  return db
}

/** Runs one statement as a signed-in user (the authenticated role with that user's id). */
export async function rowsAs(db: PGlite, user: string, sql: string, params: unknown[] = []) {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user])
  await db.exec('set role authenticated')
  try {
    return (await db.query<Record<string, unknown>>(sql, params)).rows
  } finally {
    await db.exec('reset role')
  }
}
