# Registration end-to-end — verification (second round, 2026-12-06)
Evidence is from the DISPOSABLE local stack (PostgreSQL 16 → PostgREST → real Express backend → real Vite frontend → Chromium). Hosted Supabase and any live email provider were not touched.

## What was tested, for every public account type
Personal account · Dealer · Vehicle Inspection Business · Garage & Automotive Services Business (business models register a personal account first, then the business identity).

| Step | Backend journey `registrationMatrix.live.mjs` | Browser `registration.e2e.cjs` (320 / 390 / 1280 px) |
|---|---|---|
| Chooser and form render, no horizontal scroll | – | all 4 roles × 3 widths |
| Empty submit blocked client-side, no request sent | – | all |
| Register through the real form / real endpoint | 201, correct role/status, one row (dealer: one unapproved dealer row) | all, DB row checked |
| Sign-in before email verification refused (production policy) | 403 asks to verify | all |
| Verify email through the real link; link cannot be replayed | yes | verified via the page |
| Sign in, `/auth/me`, refresh, sign out, session gone, recovery request, wrong password refused | yes (all four types) | sign-in + landing |
| Correct landing: dealer → onboarding; business → business application; personal → home | – | all |
| Duplicate email (any casing), double submit, same idempotency key, 5 parallel submits | exactly one account, no 5xx | – |
| Business: one business model per person, sign-in required, business stored under the owner, user role unchanged | yes | – |
| Privileged roles (admin, superadmin, owner, super_admin, moderator, staff) cannot self-register; mass assignment ignored | yes | – |
| 10 invalid inputs (short/blank name, bad email, weak/short password, bad phone, oversize, missing, empty, injection text) | 400 and no row, never 500 | – |
| Email provider unavailable / unknown address | account still created; resend answers identically for known and unknown emails (no enumeration) | – |

## Results (exact commands in the handover)
* `registrationMatrix.live.mjs`: **83/83** with the production verification policy (`REQ=1 … REQ_VERIFY=1`), **79/79** with the development policy; re-run on a database that already held earlier runs.
* `registration.e2e.cjs`: **132/132** (4 account types × 320/390/1280 px × 11 checks each), run against the production verification policy.
* Registration unit and integration suites (12 files, 258 tests): all pass; the one failure seen in a partial container copy (`dealerOnboardingReadiness`) needs the `runbooks/` folder and passes on the full tree.
* Frontend onboarding vitest (3 files, 32 tests): pass.

## Findings
| ID | Finding | Severity | Status |
|---|---|---|---|
| R-1 | None of the tested paths failed to create an account. No registration defect was found in the backend or the forms. | – | – |
| R-2 | The remembered "where to go next" is stored per browser. A business owner who opens the verification email on **another device or browser** signs in and lands on the dashboard, not on the business application (the application is still reachable from the dashboard). | Low (UX) | OPEN, DEC-I2: either accept, or add a "Finish setting up your business" prompt on the dashboard for accounts that registered as a business but have no application |
| R-3 | `POST /auth/login` for an unverified account returns 403 with a message but no machine-readable code (`AUTH_EMAIL_NOT_VERIFIED` is used elsewhere). The page still behaves correctly. | Low | OPEN |
| R-4 | In development without a Brevo key verification is optional by design (production always requires it). Tested both ways. | Info | – |
| R-5 | Duplicate phone numbers remain allowed (DEC-A1, unchanged). | Medium | OPEN, owner decision |
| R-6 | No real email or SMS was sent (no provider keys in the disposable stack); delivery is untested. | Blocked | live provider required |

Status: registration for all four public account types is **TESTED** on the local stack. It is **not CERTIFIED** until the same flow passes against staging with a real email provider.
