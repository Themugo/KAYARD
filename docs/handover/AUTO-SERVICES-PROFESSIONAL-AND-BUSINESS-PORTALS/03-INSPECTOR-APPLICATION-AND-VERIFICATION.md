# 03 — Inspector Application and Verification

## Two records, one policy
* **Legacy application** (`/api/inspector-applications/*`, unchanged contract): approval sets `users.role='ghost_checker'` and creates a one-person Vehicle Inspection Business (R15 fix: classified `inspection_company`; refused with 409 if the user already owns a garage).
* **Professional profile** (R16, `/api/v1/professionals/me/inspector`): person-level identity with qualifications, expiry and a governance history. `professional_profiles.legacy_application_id` can link the two; R16 does **not** auto-migrate existing inspectors (see Rollout).

## State machine (server-enforced in `kayard_professional_decide`; invalid transitions → `PROF_INVALID_TRANSITION` 409)
`draft → submitted → under_review → approved | rejected | more_information_required`; `more_information_required → submitted`; `approved → suspended | revoked | expired`; `suspended → approved (restore) | revoked`; `rejected → submitted (resubmit after edit)`.
* The person can only: edit a draft (`draft`, `more_information_required`, `rejected`), declare/remove **declared** qualifications, and submit. Status, reviewer, expiry and `user_id` in a body are rejected by strict validation (journey 49 V2; unit tests).
* `submit` needs a headline and ≥ 1 declared/verified qualification (`PROF_INCOMPLETE`).
* `approve` needs ≥ 1 **verified** qualification (`PROF_NO_VERIFIED_QUALIFICATION`) and sets `expires_at` to the earliest verified `expires_on`.
* `request_info`, `reject`, `suspend`, `revoke` need a reason (`PROF_REASON_REQUIRED`).
* The acting admin is re-checked **in the database** (`users.role in ('admin','superadmin')`, approved, not banned), independent of the HTTP guard.
* Every step appends to `professional_events` (append-only; an UPDATE is refused by trigger — journey 49 V15).

## Inspector access policy (single, coherent; replaces the contradiction)
`workforceService.inspectorStanding(userId, role)`:
1. professional profile `suspended` / `revoked` / `expired`, or `approved` but past `expires_at` → **deny** (an explicit governance action beats an old role flag);
2. professional profile `approved` and unexpired → **allow** (organisation staff can be plain `user` accounts);
3. otherwise legacy `ghost_checker` → **allow** (compatibility);
4. otherwise deny. Admin/superadmin bypass is unchanged. A **confirmed** membership in the business is required for assignment in every case.
Unit-tested in `backend/tests/inspection/r16GarageProfessional.test.js` (8 cases). NOT VERIFIED: behaviour against hosted data (no hosted copy).

## Not done / owner decisions
* Staff assignment does **not** require an approved profile (would lock out all current inspectors). Needs owner decision (F5).
* Auto-creating profiles for existing `ghost_checker` accounts: not done (no data migration was applied; hosted writes are forbidden).

## R16B update (approved decision 1)
An approved, current inspector profile is now **mandatory** for assignment (SQL `ORG_PROFESSIONAL_NOT_VERIFIED`, JS `PROF_NOT_VERIFIED`, both 409). The legacy `ghost_checker` role no longer substitutes for a profile. Admin approval of a legacy application grants a profile through `kayard_professional_grant_from_application`. Pending inspectors may submit, be invited and join a business with restricted access, but cannot be assigned. See doc 20.
