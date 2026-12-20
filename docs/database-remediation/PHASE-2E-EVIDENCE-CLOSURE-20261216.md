# Phase 2E — Evidence closure and hosted database reconciliation (2026-12-16)

**Decision: NO-GO (unchanged).** Nothing was written to hosted, deployed, committed, pushed or merged. Hosted access was read-only SELECT on project `ubvgixwhfybbyjuvxboj` only. The working tree is a ZIP extraction (not a git repo), so HEAD/branch are unverifiable.

Evidence classes: **LOCAL-VERIFIED** (executed on a disposable local DB, output seen) · **HOSTED-READ** (read-only SELECT on hosted, output seen) · **UNVERIFIED** · **BLOCKED** (needs credentials/access) · **OWNER** (needs an owner decision).

## 1. Journeys 24 and 26 (LOCAL-VERIFIED)

Full disposable-DB run 2026-12-16: **58/58 journeys exit 0, fails=0, 256/256 migrations apply, overall=PASS** (`evidence/JOURNEY-RUN-20261216-table.txt`). Assertions were strengthened, not loosened.

**Journey 24 — pending/approved dealer listing lifecycle.** Intended lifecycle, derived from code and DB guard `gov__cars_publish_guard`: a pending dealer's create returns 201 as `draft`; publishing is owner-only via `PATCH /api/dealer/cars/:id/publish` → `gov_publish_listing`; approval does **not** auto-publish earlier drafts. Each transition is now an independent single-outcome assertion (no "either state" acceptance):
- Pending dealer: 3a create = 201 + `savedAsDraft`; 3b stored status exactly `draft`; 3c absent from public list and anonymous by-id denied; 3d owner publish = 403, row stays draft; 3e DB refuses direct flip (`GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING`); 3f DB refuses draft promotion (`GOV_DRAFT_CANNOT_BE_PROMOTED_OR_AUCTIONED`); 3g still draft.
- After one-time approval: 4a draft not auto-published; 4b raw flip refused (`GOV_PUBLISH_REQUIRES_EXPLICIT_ACTION`); 4c a different approved dealer cannot publish it; 4d owner publish → exactly `available`; 4e visible in public list and by id; 4f pause removes it from the list, republish restores it; 4g the cached anonymous car page follows pause/republish.

**Journey 26 — admin user-count tile.** Documented caching: `/api/admin/stats` is cached under one shared key for `CACHE_TTL.STATS = 300 s`; there is no automatic invalidation on user changes (eventual consistency). `totalUsers` counts `email_verified OR staff role`; unverified self-registered accounts are excluded. The exact assertion `totalUsers === DB count under that rule` is restored on a fresh cache, plus: key TTL in (0,300]; within TTL the tile is unchanged after 2 new users + 1 moderator (DB moved by exactly 3); after key deletion it equals the DB and `activeStaff` rises by 1; a ban is invisible while cached; after forced expiry the refreshed `activeStaff` equals the DB's non-banned staff count; the refreshed tile is re-cached. *My earlier "cache race" explanation for the 169-vs-174 mismatch was wrong; the cause was the verified-only rule.*

**Not a defect (do not claim):** `invalidateCache("dealer")` (16 uses) and `"user"` (3) match no Redis key by pattern, but a negative control showed pause/republish behaviour correct because the public list is uncached and the by-id cache is anonymous-TTL. Recorded LOW/unproven; code unchanged.

## 2. Capture scripts (LOCAL-VERIFIED read-only)

| Script | Statements | Result |
|---|---|---|
| `supabase/preflight/CAPTURE_HOSTED_ONLY_DDL_READONLY.sql` (v1) | 9 SELECT | ran inside `BEGIN READ ONLY … ROLLBACK`, exit 0 |
| `supabase/preflight/CAPTURE_HOSTED_ONLY_DDL_READONLY_V2.sql` (new) | 13 SELECT | same, exit 0 |
| `supabase/preflight/EXPORT_HOSTED_MIGRATION_SQL_READONLY.sql` | 1 SELECT | same, exit 0 |

Method: static scan (only SELECT leading statements; no INSERT/UPDATE/DELETE/DDL/DO/COPY/set_config/nextval/lo_*) plus execution in a read-only transaction against a disposable scratch DB with stub tables. Negative control: `CREATE TABLE` in the same wrapper fails with "cannot execute CREATE TABLE in a read-only transaction". **Limitation:** a scratch stub proves syntax and read-only behaviour, not hosted output; hosted output was not produced by these scripts.

**v1 gaps fixed in v2:** function owner/ACL/SECURITY DEFINER/config/comment; the triggers using hosted-only functions (e.g. `trg_audit_logs_append_only`); unique and primary indexes; table ACL, RLS-forced flag and policies; row estimates (no row contents); dependency listing; constraints. Section "seed rows" columns `domain, capability` confirmed to exist on hosted.

**Exact output required from the owner:** the result sets of v2 statements 1–11 (and, from EXPORT, the version/name/length list, then `\copy (select statements[1] …)` per version for the SQL text). **Execution permission:** a role with SELECT on `pg_catalog`, `information_schema`, `public.admin_control_registry`, `public.admin_control_state` and `supabase_migrations.schema_migrations`; Supabase SQL editor or read-only `psql`. **Caveats:** statements 9–10 return configuration rows (review before committing); the SQL editor returns only the last statement's result when pasted together, so run statements one at a time; EXPORT lists lengths only and needs the `\copy` lines to export text. Output is evidence for a reviewed migration, never to be re-run blindly.

## 3. Reconciliation re-measured (clean replay vs hosted)

Method: fresh DB `bootstrap.sql` + all 256 repo migrations (256/256 applied), compared with hosted `information_schema`/`pg_proc` (extension-owned functions excluded). Lists in `evidence/phase2e-*-20261216.txt`. Caution: the journey DB that is kept after a full run is **mutated by journey 47**; a separate clean replay was therefore built for the diff.

| Figure (2026-12-14) | Re-measured | Status |
|---|---|---|
| 25 hosted-only functions | **25** | confirmed, same names |
| 131 repo functions missing on hosted | **131** (by name) | confirmed |
| 53 repo tables missing on hosted | **52** | differs by 1 (cause UNVERIFIED) |
| 7 hosted-only tables | **21** | **corrected**: 14 more tables exist on hosted with no repo DDL |
| 148 repo migrations absent from hosted / 40 hosted absent from repo | 148 / 40 | confirmed 2026-12-16 (HOSTED-READ) |
| Hosted: 234 tables, 148 functions | 234 / 148 signatures | confirmed |

**The 14 additional hosted-only tables** (all in code via `backend/models/_base.js`): `conversion_funnels, dealer_analytics, dealer_health_scores, escrow_anomalies, escrow_provider_integrations, escrow_risk_scores, inspection_commercial_config, inspection_provider_availability, inspection_provider_scorecards, inspection_report_downloads, job_failures, marketplace_health, notification_audit, sms_bidders`. HOSTED-READ: 13 have a CREATE recorded in hosted migration history (20260919102410 / 20260922060249 / 20260920083755 / 20260920085258 / 20260920092129); **`inspection_provider_availability` has no recorded CREATE** (open). Row estimates: all 0 except `inspection_commercial_config` ≈1. **Implication:** a rebuild from the repo alone would lack tables the application references. Remediation: owner runs capture v2, reviewed idempotent `CREATE TABLE IF NOT EXISTS` migration, applied on a branch first.

### Per-discrepancy matrix (eight questions)

Groups are shown where members share an answer; per-object detail is in `MIGRATION-OBJECT-MAP-20261214.csv` and the evidence JSON.

| Group | Repo provenance | Hosted existence | Definition/signature | Dependencies | Applied under another version? | Intentionally hosted-only? | Data/ops implication | Remediation |
|---|---|---|---|---|---|---|---|---|
| 5 undocumented admin/audit functions (§4) | none | HOSTED-READ yes | full body read §4 | admin_* tables, `users`, `audit_logs` | no CREATE found in hosted history (19 other hosted-only functions do have one) | UNVERIFIED (looks deliberate: admin control plane) | audit immutability depends on one; no app caller found in repo | capture + commit as preserved definitions; never drop/replace |
| 20 other hosted-only functions | none in repo | yes | via capture | admin_* / dispute / inspection tables | 19 created in hosted 20260919–20260922; `authorize_capability` referenced in 20260920082224 | UNVERIFIED | hosted features absent from repo replay | export hosted SQL, review, idempotent migration |
| 14 hosted-only tables (above) | none | yes | via capture | see model usage | 13 yes, 1 no | UNVERIFIED | tables near-empty | capture v2 → reviewed migration |
| 7 originally listed hosted-only tables (`admin_*`, `auction_integrity_flags`, `auction_risk_profiles`, `bid_logs`, `transactions`) | none | yes | via capture | control plane, auctions | hosted 20260920082107/082224, 20260919102410, 20260922060249–060457; `transactions` from the 2026-07/08 baseline | UNVERIFIED | control state row drives pauses | as above |
| 52 repo-only tables / 131 repo-only functions | repo migrations | **absent on hosted** (name diff) | repo | per migration | not found under other names by name diff (statement-text search not repeated for all) | no (repo-intended) | features unavailable on hosted until migrations applied | ordered branch rehearsal (§6), owner approval |

A missing history row does **not** mean the objects are absent (e.g. hosted has objects with no repo migration, and 13 of the hosted-only tables are recorded under hosted-only versions).

## 4. The five functions with no recorded CREATE (HOSTED-READ; definitions read in full, nothing changed)

All: `SECURITY DEFINER`, owner `postgres`, `SET search_path TO 'public','pg_temp'`, no comments. ACL: `postgres` + `service_role` EXECUTE for the four admin functions and `authorize_capability`; `kayard_audit_logs_append_only` EXECUTE for `postgres` only. No caller exists in `backend/` or `src/` (grep), so they are reachable only via RPC with the service role or from other hosted functions (`kayard_admin_execute_*`, themselves hosted-only).

| Function | Reads/writes | Behaviour (from body) | Notes |
|---|---|---|---|
| `kayard_admin_request_action(actor, capability, target_type, target_id, reason, payload)` | reads `users`, `admin_control_registry`; **INSERT** `admin_action_requests` | actor must be approved, not banned, admin/superadmin; capability must be enabled; superadmin-only check; reason required if flagged; status `pending` if approval required else `approved` | No audit_logs insert |
| `kayard_admin_approve_action(approver, request, reason)` | reads users/registry; locks and **UPDATE**s `admin_action_requests` | approver admin/superadmin; request must be pending; superadmin approval when registry demands; **separation of duties** (actor ≠ approver) | If the registry row is missing/disabled, `c` is NULL and the superadmin check silently passes (potential gap, UNVERIFIED by execution) |
| `kayard_admin_authorize_capability(actor, capability, reason)` | read-only | returns authorized/approvalRequired; enforces minimum_role | Does **not** require admin role when `minimum_role` is neither `admin` nor `superadmin` |
| `kayard_admin_get_control_plane(actor)` | read-only | admin/superadmin only; returns registry, control state, pending actions, last audit rows | The `LIMIT 50` sits on an outer query over a single aggregate row, so it does **not** limit the audit rows aggregated (by reading, not executed) |
| `kayard_admin_set_control_state(actor, reason, 12 flags, message)` | **UPDATE** `admin_control_state` (row `id=true`), **INSERT** `audit_logs` | superadmin only; reason required; COALESCE per flag; audits the change | The control state drives platform pause flags; only this function audits it |
| `kayard_audit_logs_append_only()` | trigger function | raises `audit_logs is append-only` for anything but INSERT | Used by `trg_audit_logs_append_only BEFORE DELETE OR UPDATE ON public.audit_logs` (enabled). **Dropping or replacing it removes audit immutability.** |

Decision: preserve all six as-is. Do not replace or drop. Capture v2 statements 1–3 will record owner/ACL/trigger text for committing as preserved provenance. The three observations above are code-reading hypotheses and are recorded as findings (see defect register), not fixed, because changing hosted-only security functions needs owner approval and a branch rehearsal.

## 5. Migration safety review

| Migration | Purpose / dependencies | Data implications | Rollback | Verified |
|---|---|---|---|---|
| `20261212100000_gov_slice2_application_revisions` | adds application revisions/withdrawal and the decision-needs-submission guard on `dealer_verifications`; depends on governance (`gov__*`) objects | additive; **guard narrowed (DI-01)**: the guard now applies only to initial decisions (`OLD.verification_status IS DISTINCT FROM 'suspended'`), so reinstating a legacy approved dealer with NULL `submitted_at` does not require re-onboarding. Hosted: 0 approved dealers lack a verification row, 0 NULL `submitted_at` (HOSTED-READ), so no hosted dealer is affected today | `supabase/rollbacks/…down.sql`; refuses if revision/withdrawn rows exist; down→re-apply verified on a scratch DB | LOCAL-VERIFIED (journey 53 incl. negative control); **not applied on hosted** |
| `20261215100000_function_search_path_hardening` | `ALTER FUNCTION … SET search_path = public, pg_temp` on 12 listed, SECURITY INVOKER functions; each skipped if absent | metadata only, no bodies/grants/data | `…down.sql` exists | LOCAL-VERIFIED; behaviour risk: a function that relied on an unqualified non-public schema would break (none found by 256-migration replay + journeys; hosted bodies not diffed) |
| `20261121170000_brand_kayard_ke_normalize_platform_config` | normalises brand values in `platform_config.platform_name`, `platform_config.branding` keys `logoText/platformName/siteName/brandName`, `system_settings.platform_name`, `website_settings.website_name` | changes only values that are exactly a known brand variant. **Does not touch transactions, references, ledger, payments, escrows or legal names.** HOSTED-READ: it would change `platform_name 'KAYARD '` and `logoText 'KAYARD'` to `KAYARD.KE`; hosted `brandTagline` is `PREMIUM AUTOMOTIVES MARKETPLACE` and is untouched (OWNER: tagline policy differs from the stored memory "VEHICLE MARKETPLACE") | **no down file** (data change; reversing needs a snapshot of the 2 values) | LOCAL-VERIFIED idempotent; not applied on hosted |

**Ordered rehearsal plan (nothing applied to hosted; each step needs separate owner approval):**
1. Confirm backup/PITR evidence (OWNER) and record the current hosted migration list.
2. Run capture v2 and EXPORT on hosted (read-only); owner supplies output.
3. Create a Supabase branch (separate approval). Apply, in order, the hosted-provenance migration built from step 2, then repo migrations from the earliest unapplied version, one at a time, recording success/failure and timing.
4. After each risky group, run: `kayard_` function-count diff, RLS policy diff, advisor run, and journeys 53/47 against the branch.
5. Apply `20261212100000` then `20261215100000` then `20261121170000` (last, low risk), verifying the dealer count/status are unchanged.
6. Roll `20261212100000` and `20261215100000` back and forward on the branch.
7. Owner reviews the diff; production application is a separate approval.

## 6. Operational issues (confirmed vs assumed)

| Issue | Confirmed | Assumed / unverified | Closes with |
|---|---|---|---|
| `escrows.warning_sent` vs `"warningSent"` | hosted logs still show 3 errors (HOSTED-READ earlier); local code fix exists but is undeployed; no alias added | which name is canonical on hosted rows | OWNER decision (FIN-1) plus a dry run on a branch |
| `p.status` error | no hosted stored function can raise it (searched) | source is a PostgREST filter or client query | Render/API log with the request line |
| `L-mxil8cwl-42703` | decodes to 2026-12-11T06:11:20Z; the listing-idempotency migration `20261211143511` was applied ~8 h later | "undefined column" error predating that migration | the Render log for that id (hosted logs are not retained that far) |
| `bids.bid_count` ×6 | still in hosted logs; local fix (`auctionIntegrityService.js`) undeployed | — | deploy after approval |
| PostgREST binary authenticity | downloaded with permission; sha256 `9f71269e61ac3a940281e93ff415760f5957e430e475ba4c3889f3ede7d5527c`, 3,772,512 bytes, `--version` 12.2.3 | not compared with the release page; no signature | owner compares the digest on the official release page |
| Backup/PITR | no tool here reports it | state unknown | OWNER shows the dashboard/plan evidence |
| Live runtime and provider validation | `validate:live-runtime` and `validate:communications:providers` fail locally for lack of credentials | live behaviour | credentials supplied by the owner |
| GitHub pipeline | workflows exist (`deploy.yml` restructured, `render.yaml` `autoDeploy:false`) | never executed in GitHub | owner pushes to a branch and shows a run |

## 7. Test status after Phase 2E edits (all LOCAL-VERIFIED, 2026-12-16)

- Disposable-DB journeys: 58/58, 256/256 migrations.
- Hosted migration history re-diffed (HOSTED-READ, repo versions vs `schema_migrations`): repo 256, hosted 148, common 108, **148 repo versions absent from hosted, 40 hosted versions absent from repo — both confirmed**.
- Backend Jest per directory plus top-level files: **4,723 passed, 0 failed, 21 skipped** (rehearsal). A single all-in-one Jest run is killed by the memory limit, so it is run per directory.
- Backend Vitest: 69 passed. `npm run test:node`: 27 passed (earlier "34" counted a different file set). Frontend Vitest: 256 files, 2,270 passed, 1 skipped. `tsc --noEmit`: no errors. `validate:brand-identity`: OK.
- Still failing for lack of credentials: `validate:live-runtime`, `validate:communications:providers` (not re-run).
