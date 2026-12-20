# Phase B final acceptance matrix (2026-12-17)

Result key: PASS (evidence executed this phase), PARTIAL, NOT MET, N/A. **Release decision: NO-GO.** Evidence is local/disposable-DB only; nothing hosted was written.

| # | Criterion | Evidence | Result | Outstanding dependency |
|---|---|---|---|---|
| 1 | About and How it works editable by an admin with draft, preview, publish, unpublish | Journey 54 (41 checks), journey 55 (browser), `publicContent.test.tsx` | PASS (local) | Hosted migration approval (D-08) |
| 2 | Default content equals the original approved copy | `publicContent.test.tsx` compares against verbatim baselines in `baseline/` | PASS | none |
| 3 | Public endpoint returns published content only; no admin/sensitive data; editing a published page does not change the live page until published | Journey 54 | PASS | none |
| 4 | Unpublish removes the published version; revision history preserved (append-only); cache invalidation | Journey 54; append-only trigger rehearsed on scratch DB | PASS | none |
| 5 | Unauthorised users cannot publish or read admin endpoints | Journey 54; write-route policy validator | PASS | none |
| 6 | One canonical footer; every link works; no duplicate public link | Schema rejects duplicate destinations (unit + schema tests); journey 57: 12 unique links, every destination opens | PASS (local) | Owner wording decisions D-02..D-04 |
| 7 | Footer logo visible | Root cause reproduced and fixed (white plate); journey 57 default and hosted-like custom logo | PASS (local) | Logo artwork text vs mandated tagline (D-02) |
| 8 | Legacy footer components and fields: not deleted without dependency analysis | Dependency analysis in OWNER-DECISION-REGISTER D-05; notices added | PARTIAL (kept, flagged) | D-05 retirement |
| 9 | Contact details: nothing invented | Footer contact empty and hidden by default | PASS | D-01 owner values |
| 10 | Body types: display separated from identifiers; no data rewrite; creation, filtering, display consistent | `vehicleBodyTypes.test.ts` (7), journey 56 (12/12): Wagon/Station Wagon match both, Truck/Pickup not merged, stored values untouched | PASS for Wagon; PARTIAL for Truck/Pickup | D-07 |
| 11 | Dealer onboarding has one editor; Command Centre only links; backend reads canonical setting | Journey 57 (browser), `onboardingSingleLocation.test.ts`, journey 53 | PASS | none |
| 12 | Approved dealers need no recurring approval; dealer operations independent; authorisation intact | Journey 53, `validate-dealer-approval-business-access`, permission validators | PASS | none |
| 13 | Dealer policy statement exact | Journey 57 asserts the exact one-time-approval text and the absence of re-approval wording | PASS | none |
| 14 | Brand: KAYARD.KE vs Kayard Motor Hub; no KAYARD; tagline | `validate:brand-identity`, journey 57 no-retired-spelling check | PASS for customer-facing text | Hosted `platform_name`/logo/tagline still carry old values (D-02, D-06) |
| 15 | Six duplicate settings pairs reconciled | Investigation complete, canonical source identified; nothing changed by rule | PARTIAL (investigated, not retired) | D-06 |
| 16 | Public Platform Management leads every group to a working canonical workflow | PHASE-B1-ACCEPTANCE-AUDIT.md: 27 completed, 4 partial, 2 not implemented, 2 developer-controlled, 1 awaiting owner of 36 | **NOT MET** (not fully centralised) | Content Studio pages/banners, homepage sections, SEO, legal |
| 17 | Migration safe, reversible, re-appliable | MIGRATION-SAFETY-REPORT-20261216100000.md; rollback idempotency defect found and fixed | PASS (scratch DB) | Not rehearsed on a hosted-like branch |
| 18 | Full suites re-run without weakening assertions | IMPLEMENTATION-AND-TEST-REPORT.md | PASS with 13 pre-existing validator failures | Fix or retire the 13 stale/credentialed validators |
| 19 | Full disposable-DB journey suite | Final run on the final code: 257/257 migrations applied, **63 of 63 journeys pass** (0 FAIL, 1999 PASS assertions, 2 pass-by-reference, 20 INFO lines), including 53, 54 (41), 55 (30), 56 (12), 57 (17) with the browser journeys on | PASS (local) | none |
| 20 | No hosted write, deploy, commit, push, live config change | Process record: only read-only SELECTs on hosted | PASS | none |
