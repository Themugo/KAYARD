# Journey and test reconciliation report (2026-12-15)

All results are from a **disposable local PostgreSQL 16 + PostgREST 12.2.3 + the repo backend on loopback**. None is production verification. Hosted was only read with SELECT.

## 1. Why the totals were 52, 56 and 57
| Number | Where it came from | Correct reading |
|---|---|---|
| **52** | The owner's wording ("the 52 database journeys"): the numbered scripts `ci/db-journeys/NN_*.mjs`, 03…52 (+99 hold) | Script *files*, not run entries. 4 are browser journeys (43, 45, 48, 50) that `run.sh` does not execute |
| **56** | My earlier message ("56 of 56") | **A miscount by me.** The real figure of that run was 57 entries. Corrected here (TST-01) |
| **57** | Entries in `summary.txt` of the 2026-12-14 full run (11 legacy `j*` + 46 numbered) | Correct for that run |
| **58** | Today's full run: the same 57 + new `53_dealer_independence` | Current figure |
Current composition: **11 legacy** (`legacy-j1` ×2, j2…j10) **+ 47 numbered** executed = **58 entries, 58 exit=0, 0 failed assertions, 256/256 migrations applied**. Numbered scripts not executed by `run.sh`: 43, 45, 48, 50 (browser; NOT RUN).
Assertions: **1,820 PASS lines** (journey 12 prints each result twice and is counted once); **1 BLOCKED** (e-mail verification round-trip needs the mail provider) and **2 NOT TESTED** (endpoints not scripted) — none is reported as passed. Per-entry table: `evidence/JOURNEY-RUN-20261215-table.md`; raw: `evidence/JOURNEY-RUN-20261215-summary.txt`.

## 2. History of the result (what changed between runs)
1. First run of 2026-12-14: 15 of 57 entries failed.
2. Triage: **1 real defect** (JRN-01: draft application decision returned HTTP 500; now 409) and stale fixtures (below).
3. Rerun of the failed set, then a clean full run (57/57).
4. 2026-12-15: dealer-independence audit found **DI-01** (reinstatement guard). Journey 53 was added; the earlier fixture workaround in journeys 30/33 (setting `submitted_at`) was **removed** so they exercise the legacy NULL case; a negative control (original migration) failed 53 §7a/§7c; after the fix everything passes; final full run 58/58.

## 3. Tests added / removed / skipped / consolidated
* **Added:** journey `53_dealer_independence` (22 assertions covering policy tests 1–8); `backend/tests/policy/dealerIndependenceContract.test.js` (3); `backend/tests/verification/applicationGuardMapping.test.js` (2); `backend/tests/cache/adminStatsCacheRefresh.test.js` (2, cache refresh); also this session: `auctionIntegrityGrouping` (3), `escrowCronAutoReleaseDefaultOff`, `bidsColumnContract`; validator `validate:brand-identity`.
* **Removed:** none. **Consolidated:** none. **Skipped:** `backend/tests/rehearsal` (21, needs a live rehearsal database), 1 frontend skip (pre-existing).
* **Modified (not removed):** see §4.

## 4. Were any assertions weakened? (full disclosure)
| Change | Direction | Reason / compensation |
|---|---|---|
| J26 #1 `totalUsers === dbAll` → `activeStaff < totalUsers && totalUsers <= dbAll` | **Looser** | `/admin/stats` is cached for 300 s so equality is racy. Compensated by the new cache test proving eventual correctness (after TTL and after invalidation) |
| J24 #3 accepts `draft` (previously `pending`/`available`); #4 accepts `draft` or `available` | **Looser / re-targeted** | Current rule (`GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING`): pending dealers keep private drafts. The *no per-listing KAYARD review* intent is retained; journey 53 §2–3 asserts the stronger independence behaviour for approved dealers |
| `individual_seller` fixtures (j7, j10, 07, 20, 29, 30) | **Re-targeted** | The retired role is refused by the database; each now asserts refusal and no stored row |
| J12, 16, 17, 21, 26, 37 send a `reason` when ending/suspending staff | Same strength | Current rule `REASON_REQUIRED` |
| J20 C7 sends a phone; J39 start date and registration order; J31 uses a draft fixture car | Same strength | Fixtures were stale (phone required; hard-coded past date; unapproved dealers cannot publish) |
| Brand strings in tests/validators ("KAYARD KE" → "KAYARD.KE", "KAYARD MOTOR HUB" → "Kayard Motor Hub") | Same strength | Owner directive 2026-12-15 |
No validator, RLS policy, grant, constraint or business rule was removed or relaxed in product code.

## 5. Disposable-database fixture exceptions — production effect
* J39 runs `alter table auction_setups disable trigger user … enable trigger user` around ONE update to simulate time passing. It affects only the throw-away `kayard_ci` database that `run.sh` drops; the trigger (`kayard_lock_published_auction_setup`) is untouched in migrations. **No production behaviour is affected.**
* Harness env `REGISTRATION_IP_RATE_LIMIT_MAX=100000`, `RECOVERY_RATE_LIMIT_MAX=100000` raise limiters only for the harness process. Production limiters unchanged.
* The `ci-owner@example.test` owner fixture and direct SQL fixtures exist only in the disposable DB.

## 6. Other suites (same day, after all changes)
Frontend Vitest **2,270 passed / 1 skipped (256 files)**; backend Jest per directory **4,723 passed / 0 failed** (21 skipped rehearsal); backend Vitest **69**; node:test **34**; `tsc` clean; `validate:*` **190 of 192 pass** — the two failures need credentials (`validate:live-runtime`, `validate:communications:providers`) and are BLOCKED, not weakened.

## 7. Binary provenance (PostgREST 12.2.3)
* Facts: downloaded with owner authorization from the official `PostgREST/postgrest` release v12.2.3 (page lists publisher *github-actions*, release dated 01 Aug); `--version` reports 12.2.3; sha256 `9f71269e61ac3a940281e93ff415760f5957e430e475ba4c3889f3ede7d5527c` (computed locally, tarball 3,772,512 bytes).
* **Authenticity is NOT established.** The release page shows no signature or attestation; the GitHub API was not accessible from this session, so the asset digest published by GitHub could not be compared; a locally computed hash only proves the file did not change after download.
* Mitigations: run only on loopback against a disposable database with throw-away secrets; never given hosted credentials. **Owner action:** compare the sha256 above with the digest shown for `postgrest-v12.2.3-linux-static-x64.tar.xz` on the release page (or build from the tagged source). Until then: UNVERIFIED (SUP-01).
