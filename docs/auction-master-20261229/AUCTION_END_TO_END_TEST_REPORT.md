# Verification record
Executed locally:
- TypeScript `npm run typecheck`: PASS.
- Focused backend Jest: 21 suites, 162 tests PASS (auction, personal-auction policy, payment routing and wallet/dealer-account regression).
- Targeted frontend: see latest branch run; initial run 44 PASS, 1 failed due to old unconditional "pay this dealer directly" success message. Assertion updated to require the new fail-closed wording, then rerun: **7 files, 45 tests PASS**.
- New fee calculator tests include above-reserve and fixed calculation, zero basis, effective date and version.
- `git diff --check`: PASS prior to reports.
Pending: real migration replay (including additive fee migration), focused DB journeys 38, 39, 75, direct SQL journey 82, full browser journey on a real disposable backend and database, release validators and broad regressions. Chromium and PostgreSQL/PostgREST unavailable locally. The branch-only audit will run migration replay, three existing HTTP/DB tests and public real Chromium screenshot matrix. No hosted or production actions. Real Daraja and email acceptance NOT TESTED.

## First isolated GitHub run (52551935322)
- Actual PostgreSQL migration replay: **284/284 PASS**; security precondition passed.
- Journey 75 manual auction HTTP: **PASS**, no failing checks.
- Journey 38: **FAIL** — legacy assertion expected grant denial rather than the current global personal-selling-disabled denial. Fee checks and refund/tenant checks passed, including frozen 3% on surplus after re-award.
- Journey 39: **FAIL** — obsolete platform fallback assertion and real scope mismatch (database reports dealer_exempt, JS routing previously expected not_private_seller). Correct the normalization and require explicit blocked/no recipient when automation is disabled. All remaining reported communication checks passed using the email stub, not production delivery.
- Chromium: **FAIL before rendering** — npm dependency installer crashed reading edgesOut. Isolated pinned Playwright install replaces the in-place install.
- Full frontend regression: **284 files, 2,531 tests passed, 1 skipped**.
- Build: **PASS**; existing large-chunk warning.
- Release, migration preflight (284 unique versions), migration hygiene: **PASS**.
- Resilience Jest: initially two failures due to newly mandatory positive seller classification in old provider fixtures; did not alter provider-outcome assertions. Positive verified personal seller fixture at the eligibility boundary restores the intended test, and rerun **25 PASS**.
- Follow-up review workflow includes existing direct SQL dual-control journey 82. Real connected browser journey and all 38 surfaces are still not certified.
