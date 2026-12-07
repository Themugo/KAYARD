# Canonical dealer identity & application lifecycle — design (PROPOSAL, awaiting approval; nothing implemented)
## 1. Canonical identity
`dealers.id` is the canonical **business** identity; `dealers.user` is its **owner** (already one-to-one, unique). Everything hangs off it: applications, verification documents, staff, listings. A real-world dealer must never hold two `dealers` rows. Guards (all DB-enforced, then API, then UI):
1. `uq_dealers_user_canonical` and `dealers_business_name_unique` required wherever the app runs (absent on hosted → included in hosted prerequisites).
2. **Phone-level identity guard:** normalised phone (254…) may belong to one dealer account; a second dealer registration with the same phone returns a controlled 409 `DEALER_IDENTITY_EXISTS` ("sign in, or recover your account") and writes a `dealer_identity_flags` row for review. (Decision D-1: block vs flag-only.)
3. Near-duplicate names (prefix/containment, e.g. `X` vs `X Ltd`) raise an **admin flag**, not a block.
4. Read-only view `dealer_identity_conflicts` (phone, email-domain+name, normalised name) drives the reconciliation report; reconciliation is an explicit audited action (link / mark distinct / retain), never an automatic merge or delete.
## 2. Application model (extends the governance E1 table; no second status system)
`registration_applications` (kind `dealer`) gains: `business_id → dealers.id`, `superseded_by → registration_applications.id`, `revision_no`, `withdrawn_at`, `correction jsonb` (sections[], documents[], message, requested_by, requested_at). States (CHECK): `draft, pending_review, correction_required, approved, rejected, withdrawn, superseded` (+ existing `reset_for_reapplication` retained as history marker). **RESUBMITTED** is `pending_review` with `revision_no+1` and `resubmitted_at` (Decision D-2) to avoid a state with no distinct behaviour.
**Open states** = `draft, pending_review, correction_required`. Partial unique index `(business_id, kind) WHERE state IN (open)` in addition to the existing per-user index. Closed states never conflict.
`dealer_verifications` stays the *current working document set* (unique per user, API-compatible); each submission is frozen into `registration_applications.snapshot` so history is never overwritten.
## 3. Transition matrix
| From → To | Actor | Reason | Notes |
|---|---|---|---|
| (none)→draft | system on registration | – | registration creates draft, not "pending review" |
| draft→pending_review | owner | – | requires complete mandatory data/documents |
| pending_review→correction_required | reviewer | **mandatory** + sections + documents | no overwrite; owner notified |
| correction_required→pending_review | owner | – | new `revision_no`; snapshot kept |
| pending_review→approved | reviewer/SA | – | DB function enforces eligibility (profile, submitted, required paperwork) |
| pending_review/correction_required→rejected | reviewer/SA | **mandatory** | owner may open a new attempt |
| draft/pending_review/correction_required→withdrawn | **owner only** | optional | before withdrawing UI explains consequences |
| open→superseded | system, on owner's replacement submit | – | `superseded_by` set; atomic |
| rejected/withdrawn/superseded→(new attempt) | **owner only** | – | new `attempt_no`, one open at a time |
Superseded/withdrawn/rejected cannot be approved; an older attempt can never overwrite a newer one (guarded by `attempt_no`/state in the SQL function).
## 4. Atomic submit (`dealer_submit_application`, SQL function)
`SELECT … FOR UPDATE` on `dealers.id` (advisory lock fallback) → verify caller owns the business → validate payload/documents → mark previous open attempt `superseded` (set `superseded_by`) → insert new attempt `pending_review` → update `dealer_verifications` → insert `account_status_events` + notification outbox row → commit. Any failure rolls back; the previous application is untouched. Idempotency key on the API call. Concurrency target: 5 simultaneous submits → one winner per revision, zero open duplicates.
## 5. Admin queue
View `dealer_review_queue`: **one row per `dealers.id`** with latest application, status, completeness (required/missing documents from the paperwork policy), previous-attempt count, last review activity, flags. Never-submitted dealers appear under "Not submitted", not "Pending review". Counts: unique dealers vs applications. Backend returns authorised `actions[]`; approval ineligibility returns structured blockers (what is missing, why, who must act), not a bare 409.
## 6. Owner workspace & deletion
Dealer dashboard "Registration" tab: status, reviewer feedback, document checklist, edit/replace documents, save draft, resubmit, withdraw (with consequence text), history, account deletion. Owner deletion: recent re-auth (existing step-up utility) → consequences screen → request → retention inspection (existing `accountDeletionGuard`) → **anonymise by default**, hard delete only if retention allows and separately permitted → revoke sessions/refresh tokens → immutable audit. Admin hard-delete of dealers removed (Decision D-7).
## 7. Migrations (local first, rollback each)
M1 flags/views + backfill correction (never-submitted → draft) · M2 business_id/superseded_by/revision/correction columns + CHECK + partial unique index (preflight: abort if existing open duplicates; list them) · M3 `dealer_submit_application`, `dealer_withdraw_application`, `dealer_request_corrections`, queue view · M4 owner deletion request tables. Existing duplicates: reconciliation report first; constraints added only after rows are resolved.
## 8. Hosted prerequisite (NOT authorised)
Hosted lacks 123 newer repo migrations incl. governance, business-name uniqueness and `uq_dealers_user_canonical`. Hosted dealer data is tiny (3 dealer accounts) but every change needs separate explicit authorisation and a reviewed, ordered runbook.
