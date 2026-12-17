> **Evidence rule.** Everything marked LOCAL was executed in a sandbox on a fresh PostgreSQL 16 replay. Everything marked HOSTED is **BLOCKED / UNKNOWN**: the sandbox cannot reach Supabase (DNS fails; the HTTPS proxy returns 403 for the project host), so the hosted database was **not inspected** and nothing below claims otherwise.

# Release decision
**Code: ready to merge via PR (squash).** **Hosted database: the consolidation ZIP reports the listing-idempotency contract was reconciled on hosted; that was not independently verified here. Treat as UNCONFIRMED until the read-only probes are run; listing creation will keep failing with the 503 "being updated" message until the missing migration(s) are applied.**

## Pending production approvals (none executed)
1. Take a Supabase backup / confirm PITR.
2. Run the two read-only scripts; review which listing/governance migrations are missing.
3. Approve applying only those, in dependency order, one at a time (SQL editor), re-running `/api/admin/listing-readiness` after each.
4. Approve the governance data backfills after reviewing their dry-run counts.
5. Approve `20261214100000_unverified_account_lifecycle` and the first automatic sweep (list first).
6. Merging to `main` deploys to Vercel + Render: do it after (3) so the new code and database agree.

## Rollback plan
- Code: revert the squash commit on main.
- `20261214100000`: `supabase/rollbacks/20261214100000_unverified_account_lifecycle.down.sql` (already-purged accounts are not restored; see audit rows `UNVERIFIED_ACCOUNT_PURGED`).
- Earlier migrations: matching `supabase/rollbacks/*.down.sql`.
- Disable the sweep instantly with `UNVERIFIED_ACCOUNT_CLEANUP_ENABLED=false`.


## Release gates (directive Part 18) status
Source reconciliation: partial (91 stale backend tests remain). DB reconciliation: LOCAL only. Browser acceptance: NOT RUN. Deployment is therefore NOT recommended yet; backend (Render) must precede frontend (Vercel).


---
# UPDATE 2026-12-14 (database-connected session) — supersedes the "BLOCKED / UNKNOWN" statements above

## DECISION: **NOT READY for production release.**

### VERIFIED (executed, output seen)
- Hosted project `ubvgixwhfybbyjuvxboj` inspected with read-only SELECTs only (details: `HOSTED-INSPECTION-RESULT.md`). Nothing on hosted was written.
- Hosted is **missing three local migrations**: `20261210100000`, `20261212100000` (not purely additive: CHECK replacement, new table, 7 functions, 5 triggers, baseline backfill of 3 rows), `20261214100000`. `20261213100000` is already on hosted via `20261211143619` — do not apply. The earlier claim that hosted was reconciled is contradicted (log: `registration_applications.withdrawn_at does not exist`).
- Hosted data: 8 users, 3 cars, 0 bids, 0 escrows; all 10 `cars.images` entries are https Cloudinary objects (0 relative/http).
- Local gates: backend Jest per directory 4,732 / 0 failed; backend Vitest 69; node:test 34; frontend Vitest 2,270 passed (1 skipped); `tsc` clean; `npm run build` OK; migration validators pass; 192/195 `validate:*` scripts pass (a re-run after the final fix of `validate:release` passes).
- Real code defects fixed locally: maintenance audience for personal accounts; Cloudinary orphan cleanup on idempotent replay/conflict; hourly `bids.bid_count` 42703 (auction integrity detectors); silent wrong weekly trend and ignored `$sort` in the integrity dashboard (now grouped in JS, unit-tested); seller-state fallback for retired roles; escrow role check `!seller.role === "user"`; admin error-code rename.

### UNVERIFIED / BLOCKED
- Backup / PITR status. Render logs and the root cause of `L-mxil8cwl-42703` (no dealer-listing 42703 appears in hosted Postgres logs).
- `validate:live-runtime` and `validate:communications:providers` (need service-role / email credentials).
- Phase 4 real-system acceptance (personal, dealer pending/approved/rejected/suspended, staff, unverified signup release, dealer listing with photos) — NOT RUN; needs the migrations first.
- FIN-1: `escrows."warningSent"` vs `warning_sent` in the escrow cron (11 hosted errors) — needs an owner decision and dry run; escrows table is empty.
- Remaining Postgres log errors `bids.paid_at`, `p.status`, `analytics_sessions_pkey` — source not located.

### Owner approvals required before anything proceeds
1. Confirm backup/PITR. 2. Approve applying `20261210100000` → `20261212100000` → `20261214100000`, one at a time, then `migration repair` only after each is genuinely applied. 3. Review the 3 unverified-account candidates before the cleanup job ships. 4. Decide FIN-1. 5. Approve branch → PR → squash-merge; deploy Render before Vercel.


> **CORRECTION:** the 'three migrations missing' statement above is superseded by `DATABASE-RECONCILIATION.md` — hosted is missing ~53 tables / many functions (wallets, ledger, auction registration & holds, professional/garage, chat outbox, site designs…). Decision stays **NOT READY**; the database plan is a branch rehearsal of the whole missing chain, not three migrations.
