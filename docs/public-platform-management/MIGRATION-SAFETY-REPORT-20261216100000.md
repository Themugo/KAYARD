# Migration safety report: `20261216100000_public_content_documents`

Status: **NOT applied to any hosted database.** Applying it needs owner approval (see OWNER-DECISION-REGISTER.md, D-08).
Evidence labels: VERIFIED = executed and output seen on a disposable local PostgreSQL 16 database; HOSTED-READ = read-only SELECT on project `ubvgixwhfybbyjuvxboj`.

## 1. What it creates
| Object | Detail |
|---|---|
| `public.public_content_documents` | PK `kind` text CHECK in (`about`,`how_it_works`,`footer`); `draft` jsonb; `draft_revision` int >= 0; `published` jsonb; `published_revision` int; `published_at`; `published_by` uuid; `updated_at`; `updated_by` uuid. CHECK: `published` and `published_revision` are both null or both set. |
| `public.public_content_revisions` | `id` uuid PK (gen_random_uuid); `kind` FK to documents; `revision` int; `action` CHECK in (`draft`,`publish`,`unpublish`); `content` jsonb; `actor_id`; `created_at`. |
| Index | `idx_public_content_revisions_kind (kind, created_at DESC)`; plus the two PK indexes. |
| Trigger | `trg_public_content_revisions_append_only` BEFORE UPDATE OR DELETE, calls `public.kayard_append_only_guard()`. |
| Seed | Three rows (`about`, `how_it_works`, `footer`) with `draft` and `published` NULL. No public content is published by the migration. |

It does not touch, alter or drop any existing table, column, function, policy or data. It is additive.

## 2. RLS and privileges
- RLS enabled on both tables; **no policies**, so no row is reachable by `anon` or `authenticated` through PostgREST.
- `REVOKE ALL ... FROM PUBLIC, anon, authenticated`; `GRANT SELECT, INSERT, UPDATE` (documents) and `SELECT, INSERT` (revisions) to `service_role`.
- VERIFIED: RLS flag is true on both tables; `anon` SELECT returns `permission denied`.
- Observation (VERIFIED): on the disposable DB `service_role` shows wider table privileges (including DELETE/TRUNCATE) because the bootstrap installs Supabase-style default privileges. The same default-privilege behaviour exists on hosted Supabase, so the narrow GRANT does not remove them. The append-only trigger still blocks row UPDATE/DELETE on revisions for every role; TRUNCATE is not blocked by a row trigger. This matches how the other append-only history tables behave and is recorded rather than changed.
- Public pages never read the tables directly; they read `GET /api/public-content/:kind` (published copy only).

## 3. Dependencies
- `public.kayard_append_only_guard()` must exist. HOSTED-READ: it exists on hosted (defined by `20261201100000`, search-path hardened by `20261215100000`). The earlier assumption that it depended on `20261209095000` was wrong; no unapplied migration is needed for this function.
- `gen_random_uuid()` (core in PG13+). No extensions required.
- HOSTED-READ: `public_content_documents` / `public_content_revisions` do not exist on hosted, so there is no name clash.
- Application dependency: backend `publicContent.service.js` uses `getSupabase()` (service role). Until the migration is applied the API must be deployed with the tables present, otherwise the admin editor shows an error and public pages fall back to the built-in defaults (frontend `publicContentDefaults.ts`), which equal the approved copy.

## 4. Existing-data implications
None. New empty tables plus three empty seed rows. Nothing in `platform_config`, `system_settings`, `cms_pages` or branding is read, copied or modified.

## 5. Rollback (`supabase/rollbacks/20261216100000_public_content_documents.down.sql`)
VERIFIED on a disposable DB (final version of the script):
- Refuses (RAISE EXCEPTION) while any revision row exists.
- Refuses while any `draft` or `published` content exists.
- Drops both tables when everything is empty; running it a second time is a no-op (idempotent).
- Defect found and fixed during this rehearsal: the first version evaluated `EXISTS (SELECT ... FROM public_content_revisions)` at plan time, so a second run (tables already gone) failed with "relation does not exist". The checks now use dynamic SQL guarded by `to_regclass`.
- Because revisions are append-only, clearing them before rollback requires a deliberate operator `TRUNCATE`. This is intended: it prevents silent loss of edit history.

## 6. Reapplication
VERIFIED: applying twice is a clean no-op (`IF NOT EXISTS`, `DROP TRIGGER IF EXISTS` then `CREATE TRIGGER`, `ON CONFLICT DO NOTHING`). Apply, rollback, reapply restores exactly three empty seed rows.

## 7. Compatibility with hosted schema
- No hosted objects are altered, so there is no conflict with hosted drift.
- Forward-only migration policy respected; the rollback lives outside `supabase/migrations/`.
- Hosted `schema_migrations` registers only what the owner applies; this migration is **unregistered** and still unapplied. Recommended order if approved: apply to a Supabase branch or staging first, run journeys 54/55/57 against it, then production, then deploy the API/web build.

## 8. Not verified
- Behaviour on an actual Supabase branch/hosted instance (no write access by rule).
- PostgREST schema cache reload on hosted after apply (`NOTIFY pgrst, 'reload schema'`); the service uses PostgREST so this must be done after applying.
