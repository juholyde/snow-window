# AGENTS.md

Public ski-trip availability board. Read README.md first.

## Rules of this repo

- **The database enforces the guardrails.** The publishable key ships in a public page and there is no sign-in, so a limit that exists only in the client is not a limit. Anonymous visitors reach `app_snow_window` only through security-definer functions; never add a table policy for `anon`. Change the SQL first, with a test in `tests/migration.test.ts`, then mirror the limit in `src/lib/rules.ts` (used by `LocalStore`).
- **Migrations** are named `<ts>_app_snow_window__<what>.sql`; ones that add tables end with `select platform.gate_tables('snow_window');`. Push them from `~/projects/supabase-sandbox`, never from this repo.
- **Revoke PUBLIC by name.** Postgres gives PUBLIC execute on every new function, and `alter default privileges in schema` cannot take it away. Each migration that creates a function ends with `revoke execute on function … from public` for it, then grants what the app calls to `authenticated`. The function-grants test in `tests/migration.test.ts` fails otherwise.
- **Stable error codes.** Functions raise short codes (`board_full`, `not_your_row`, `day_outside_season`); `src/lib/supabaseStore.ts` maps them to copy.
- **Tests ship with logic.** `bun run check` exits 0 before a commit: typecheck, Biome lint with warnings as errors, tests, build. CI runs the same command. A lint rule turned off carries its reason next to it in `biome.jsonc`; a one-line exception uses `biome-ignore` with a reason.
- **The goal loop** lives in `goal.json` at the repo root (`.claude/goal.json` is a symlink to it for old tools).
- **Stack** follows the wiki's tech-stack page: Vue 3 + TypeScript + Vite on Bun, Vitest, Biome, GitHub Pages + Supabase sandbox.
- **Never** commit a service-role key. The publishable key is public by design.
