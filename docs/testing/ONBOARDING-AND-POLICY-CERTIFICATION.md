# Onboarding and Policy Certification (test plan; no new results claimed yet)
Status: **PLANNED**. Only already-run results are listed in section 3.

## 1. Matrix to build (from prompt section 13)
Policy: each preset x each account category; each verification profile item; publishing axis; existing-account treatment; version change; supersede/rollback.
Lifecycle: draft, submit, correct, resubmit, supersede, approve, reject, withdraw, reset, deletion request, anonymise.
Security: non-owner withdraw/reset (403); admin delete dealer (blocked); unauthorised reviewer approve (403); unapproved dealer on restricted ops (403); cross-dealer (404/403); concurrent submissions (one open row); approve vs withdraw race (exactly one wins); last Super Admin protection.
UI: every option, save, validation error, confirmation dialog, review state, empty state; layouts at 320/360/390/430/tablet/desktop.

## 2. Method
LOCAL-LIVE journeys in `backend/tests/journeys/*.live.mjs` against local Postgres; Jest regression; Vitest; browser tests in the built-in browser. Exact commands and counts recorded per slice.

## 3. Already executed (carried forward, labelled)
- Dealer staff E1 live: 59/59. Dealer queue F1 live: 7/7 (`docs/testing/evidence/F1-dealer-queue-live-output.txt`). Vitest 352/352 on admin pages + dealer-decision util; tsc clean; ESLint 0 errors.
- NOT verified: full backend Jest in the user's repo; any hosted behaviour beyond the read-only queries in the inventory.
