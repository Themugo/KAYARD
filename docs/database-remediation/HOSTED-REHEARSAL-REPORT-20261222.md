# Hosted-shaped rehearsal (local, free) — 2026-12-22

Method (no billable branch, nothing sent to hosted): built a local Postgres 16 database from only the migrations hosted already has (plan action `mark_applied`, 134 files), then applied every remaining plan row (`apply` + `apply_after_review`) **in order, each in its own transaction, stopping at the first failure** — the same order `tools/apply_hosted_migrations.sh` uses.
Limits: hosted-shaped, not hosted. Hosted data (9 users, 3 cars) and hosted-only drift beyond the captured objects are not modelled; the probe that classifies migrations is heuristic. This is strong evidence the chain is safe to apply, not proof.

## Results
| Phase | Scope | Result |
|---|---|---|
| 0 Shape | 134 already-applied migrations | 133 ok; 1 dependency gap (`20261211144354` needs `sync_dealer_profile_from_user`, which hosted has from the partly-present `20261001090000`) — reproduced by applying that file first |
| 1 | 20260908… → 20261001090000 (incl. re-applying the partly-present `20261001090000` on top of hosted-like state) | all ok |
| 2 | 20261001… → 20261207… (auction, support, garage, private-seller, Stage E, chat outbox, …) | all ok |
| 3 | 20261208… → 20261220130000 (revoke sweeps, lifecycle, search_path hardening, rename `kayad_`→`kayard_`, capture) | all ok |
| 4 | New: `20261220140000` privilege parity, `20261220150000` RLS initplan + btree_gist | ok; idempotent |
| Fresh replay | all 269 migrations on an empty database | 0 failures |

## Defects found by the rehearsal and fixed
1. **Fresh-environment privilege gap (security).** A database built only from migrations left `kayard_create_dealer_listing_atomic(uuid,jsonb,text,text)` and several trigger functions executable by `anon`/`authenticated` (hosted does not: verified 0 exposed). Cause: `20261211143511` revoked only from `PUBLIC`. Fixed forward by `20261220140000_revoke_client_execute_on_definer_and_trigger_functions.sql` (no-op on hosted). After it, 0 SECURITY DEFINER/trigger functions are client-executable on both the fresh and the hosted-shaped database, and `service_role` keeps EXECUTE on all of them.
2. **Plan classification.** 22 migrations had weak "already applied" evidence (≤3 probed objects, not in hosted history); moved to `apply_after_review`. One of them (`20261110140000`) has a hard prerequisite hosted lacks (`private_seller_capabilities`), which would have failed if marked applied.
3. **Advisor items fixed by migration** (`20261220150000`): 56 bare `auth.*()` policies wrapped as `(select …)` (unwrapped-then-wrapped once, so no double wrapping); text-equivalent to the originals after removing the wrapper (0 differences); second run rewrites 0. `btree_gist` moves to `extensions` only if that schema exists; the `featured_campaign_no_overlap` exclusion constraint still rejects overlapping campaigns afterwards (tested).
4. Earlier fix kept: capture migration for 20 hosted-only tables and 23 functions (`20261220118000`).

## Behaviour checks on the rehearsed database
- Unverified-account lifecycle: a brand-new unverified account is refused (`TOO_YOUNG`); a 30-hour-old one is purged.
- Backend regression, security and policy suites: 3566 tests, 0 failures. Migration validators: PASS.

## Still not done / not touched
- **Hosted is unchanged.** Applying requires your go-ahead and a restore point.
- "Multiple permissive policies" (31 tables) are not merged: that changes who can read what and needs a per-table review.
- `kayard_owner_*` stays a held-back, owner-gated candidate (runbooks/stage5b…).
- Browser/E2E acceptance tests and a live listing attempt on hosted were not run.

## Proposed hosted phases (each is small, ordered, stoppable with `--through <version>`)
1. Mark-applied rows only (history inserts, no DDL).
2. Additive and low-risk: capture `20261220118000`, lifecycle `20261214100000`, search_path hardening `20261215100000`.
3. Feature domains (`apply` rows), in file order, with `--include-review` only after phase 2 is verified.
4. Rename `20261220120000`/`130000`, privilege parity `140000`, advisor fixes `150000`; then deploy backend, then frontend.

---
## Addendum (same day): remaining areas closed locally

**Multiple permissive policies — fixed by `20261220160000_merge_overlapping_permissive_policies.sql`.** Permissive policies for the same table, role and command are OR-ed by Postgres, so merging them is exact. FOR ALL policies that overlap are split per command; `USING false` FOR ALL policies become RESTRICTIVE deny policies for INSERT/UPDATE/DELETE. Proof on the fresh 269-migration database: 241 of 241 before-expressions are present after the merge, 0 newly permitted (table, role, command) combinations, 0 expressions that did not exist before, 0 remaining overlaps on the same table, role and command; a second run changes nothing (8 ALL policies split, 10 groups merged, 12 policies dropped locally). Merged policies are renamed `<table>_<cmd>_merged` and commented with their origin. The step is catalog-driven, so it also covers hosted-only policies; groups whose role lists differ are intentionally left alone.

**Owner governance — rehearsed, still held back.** The candidate applies after the full chain, re-applies cleanly, and its rollback refuses without the export confirmation flag and rolls back cleanly with it. One gap found and fixed in the candidate: the trigger function `kayard_owner_events_immutable()` was executable by `anon`/`authenticated`; the candidate now revokes it (all 14 other owner functions were already service-role only). `ownerMigrationContract` tests pass (12/12). It is NOT placed in `supabase/migrations`; activation remains the owner's decision D1 in the Stage 5B runbook.

**Live listing and browser journeys — run locally against the real stack.** Real backend + real PostgREST 12.2.3 + Redis + Cloudinary/Brevo stubs on a disposable database built from all 270 migrations (including every new one): the complete `ci/db-journeys/run.sh` suite finished `overall=PASS`, every journey `fails=0` (the full per-journey list is in `LOCAL-FULL-JOURNEY-SUMMARY-20261222.txt`), covering personal and dealer listing creation, publish/pause, listing-number stress, exactly-once idempotency, registration email lifecycle, dealer suspension, the pre-rename database compatibility journey and the browser journeys. This is NOT a run against hosted: a live listing on hosted still needs the hosted migrations applied first, then one real listing attempt by you.
