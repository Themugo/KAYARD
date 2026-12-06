# Core Platform Certification — Stage E (second pass)
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · Evidence from DISPOSABLE local stacks only. Hosted Supabase untouched.

## Verdict: **NOT CERTIFIED.** Overall **TESTED, with IN PROGRESS and BLOCKED parts.** Not 100%.

| Area | Status | Why not CERTIFIED |
|---|---|---|
| Personal registration | TESTED | duplicate phone open; journey at one viewport |
| Dealer onboarding (one approval) | TESTED | journey at 1280/390 only |
| Independent business operations | TESTED | no image upload locally |
| Ownership transfer garage/inspection | TESTED | UI journey at 390 |
| Ownership transfer dealer | **BLOCKED** (DEC-B2) | design options only |
| Admin dashboard | **IN PROGRESS** | 13-area redesign not done; legacy controls not click-audited |
| Superadmin governance | TESTED (read, enforcement) / IN PROGRESS | admin-role mutation owner-gated (DEC-G1) |
| RLS / tenant isolation | TESTED locally | hosted unverified |
| Storage policies | **BLOCKED** | hosted-only configuration |
| Ledger preservation | TESTED | — |
| Browser: portals x 6 viewports | TESTED (303/303) | journeys not repeated per viewport |
| Hosted production | NOT TOUCHED | blockers below |

## Test totals (exact commands in the handover)
- **Backend jest (279 files, run in 14 chunks):** 4,602 passed, 21 skipped, **1 failed**.
  The one failure is `tests/regression/stage5e1BrevoAdapterRetry.test.js` R1: it expects the default sender `noreply@kayad.space` but the code's default is `no-reply@kayard.co.ke`. No file I changed is involved (I did not touch email code). It is a stale expectation or an unfinished domain change in the working tree — **not suppressed**; decision DEC-H1 (which sending domain is authoritative; Brevo needs the sender validated).
- **Frontend vitest (253 files):** 2,229 passed, 1 skipped, 0 failed after one fix of mine: my new pages added colour classes so `darkThemeLayer` was stale; regenerated with `node scripts/generate-dark-theme.mjs` (additive only). One run also showed a load-induced timeout in `LoginPage.ownerMfa`; it passes alone and in the later full run.
- **`PublicSweep1105`:** failed earlier because the container copy lacked `public/`. With the full tree (public/robots.txt is tracked in git and present on the device) it **passes**. Genuinely environmental, not a missing application asset.
- Backend vitest 61/61; node:test 27/27.
- Live journeys on a freshly replayed DB (240 migrations, fails=0 with stubs): coreJourney 127, coreOperations 30, ownershipTransfer 38, adminGovernance 37, accountEnforcement 19 — all pass. rlsAudit 16/16, rlsWriteAudit 25/25 blocked.
- Ledger runner: E1/E2 51, subscription 15, refunds 17, downloads 12, identity 21 + concurrency, 0 failures.
- Browser: core 58/58, portals 303/303, route crawl (0 page errors).

## What blocks CERTIFIED
1. Owner decisions DEC-A1, B2, C1/C2, E1, F1, F2, G1–G4, H1.
2. Hosted read-only inspection (grants, policies, storage, 8 undefined owner-governance functions) — owner approval required.
3. Admin 13-area redesign and click-level audit of legacy controls.
4. Journey-level (not just render-level) browser runs at every viewport.
5. The failing Brevo sender test resolved.

## Hosted production blockers
Six new migrations unapplied and future-dated (renumber decision); hosted state unread; storage policies unknown; `rls_auto_enable` and realtime publication exist only on hosted; P1 hosted-missing functions (10 money-path, 8 owner-governance) need policy and authorization before any apply. Nothing was changed on hosted.

## Addendum 2026-12-06: registration re-verified
All four public account types (personal, dealer, inspection business, garage business): backend matrix 83/83, browser 132/132 (320/390/1280), 12 registration unit/integration suites pass. No registration failure found. See `STAGE-E-REGISTRATION-END-TO-END-CERTIFICATION.md`. Overall status unchanged: NOT CERTIFIED.
