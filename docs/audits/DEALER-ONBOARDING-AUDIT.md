# Dealer onboarding audit (Stages A–B summary)
**Baseline (read-only):** repo `…/KAYARD-KE`, branch `hero-r2-photography` @ `5229ca5128e4…` (user machine); my cloud copy includes hero R2, governance E1 (local) and dealer-staff E1. No git writes, no branch switch, hosted DB read with aggregate SELECTs only.
## Data model today
| Concept | Table / key | Notes |
|---|---|---|
| Owner account | `users` (role `dealer`, `status` pending/approved/rejected/suspended) | one row per login; email unique; **phone not unique** |
| Dealer business | `dealers` (`user` unique locally; business_name; approved; is_suspended) | local: unique normalised name index; **hosted: neither index exists** |
| Application | `dealer_verifications` (unique per `user`; documents jsonb; submitted_at; verification_status; info_request_*) | overwritten on resubmit; no versions |
| Governance (local only) | `registration_applications` (attempt_no, prior_attempt_id, one open per user+kind), `account_status_events` | not on hosted; backfill maps pending→pending_review (defect, see root-cause report) |
| Decisions | DB function via `dealerApproval.service` (blockers: profile, verification, paperwork policy) | atomic in DB function; mapped errors |
| Owner actions | `POST /api/verification/submit`, phone OTP | **no withdraw, reset, resubmit-with-history, self-deletion** |
| Admin actions | approve/reject/request-info/suspend/reinstate; superadmin hard delete | hard delete conflicts with new rule |
## Hosted-read summary (aggregates)
3 dealer users (2 pending, both unsubmitted, sharing a phone), 4 `dealers` rows, 1 verification row; no business-name unique index; no `registration_applications`; latest migration 20260922. Local: 159 dealer users, 44 pending, 33 pending without a submission, 7 phones shared by multiple accounts (11 on one test number).
## Checks requested, status
Duplicate identity creation — **found** (phone/near-name). Race conditions — per-user unique row protects the row, replacement flow not atomic/versioned: **to test**. IDOR/owner checks — admin routes admin-only; owner routes use `req.user`: **NOT TESTED for this flow**. Document ownership — **not audited in depth**. Notification duplicates, audit-write failure — **NOT TESTED**. Session revocation on deletion — exists in admin delete path (tokenVersion + refresh revoke, SRC); no owner path.
