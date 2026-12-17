# Dealer Independence and Approval Policy (permanent business requirement)

**Principle.** KAYARD.KE approves a dealer **once**, at initial registration/onboarding. After approval the dealer runs their own business: listings and edits, prices, inventory/availability, enquiries and customers, dealership profile, staff/teams/permissions, normal workflows. KAYARD.KE is not the routine manager or approver of dealer businesses.

## Prohibited (do not introduce)
Recurring dealer approval · routine listing re-approval · re-approval of price/inventory changes · routine approval of staff or business decisions · re-application for an already-approved dealer without a separately documented policy basis.

## Retained platform responsibilities (separate from onboarding approval)
Identity requirements, prohibited content, fraud prevention, security, legal compliance, customer protection, misrepresentation, complaints and disputes. A dealer may be investigated or **suspended** for a genuine violation (Admin requests; a Super Admin other than the requester decides — existing governance). **Reinstatement does not require a fresh application** unless a documented policy says so.

## Implementation map (verified)
| Concern | Where | Status |
|---|---|---|
| One-time onboarding decision | `approve-dealer` / verification transitions; DB guard `gov__guard_decision_needs_submission` (initial decisions only) | VERIFIED locally (journey 53 §1) |
| Listing/price/inventory independence | `PUT /api/cars/:id`, `/api/dealer/cars/:id/{publish,pause,mark-sold}`; `gov__dealer_may_publish` consults only dealer approval/suspension | VERIFIED locally (53 §2–3) |
| Staff & permissions | `/api/dealer-platform/team/*` (owner-controlled; no platform approval) | VERIFIED locally (53 §4) |
| Enforcement | suspension requests + second-Super-Admin decision (journey 33) | VERIFIED locally |
| Reinstatement | reinstate request + decision; **no new application/revision** | VERIFIED locally (53 §7, 33) |
| Isolation | owner scoping/RLS; cross-dealer 403/404 | VERIFIED locally (53 §4c, §8; journeys 16, 24) |

## Defect found and fixed (DI-01)
Migration `20261212100000` guard `gov__guard_decision_needs_submission` blocked **any** transition to `approved` when `dealer_verifications.submitted_at IS NULL`, including **reinstating a suspended, previously approved dealer**. Historical dealers pre-date submission tracking, so a legacy dealer could be suspended and then never reinstated without inventing a submission — contrary to this policy. Fix: the guard now applies only to the *initial* decision (`OLD.verification_status IS DISTINCT FROM 'suspended'`). Negative control: with the original migration, journey 53 fails 7a/7c (409 "application is a draft"); with the fix all pass. Application-layer defect JRN-01 (500 instead of 409 on the guard) is also fixed.
* **Hosted impact today (read-only, 2026-12-15):** `dealer_verifications` has 2 rows, both `approved`, **0** with NULL `submitted_at`; 4 dealers, none approved without a verification row. The migration is not applied on hosted; the fix ships with it.
* Other checked items: no recurring-approval job exists (`deadlineService` only reminds/“expires” *pending* applications; it never changes approved dealers — its “Verification Expired” message is cosmetic and should be reworded, low).

## Regression evidence
`ci/db-journeys/53_dealer_independence.mjs` (real HTTP, disposable DB) covers requirement tests 1–8; `backend/tests/policy/dealerIndependenceContract.test.js` (static guards); `backend/tests/verification/applicationGuardMapping.test.js`. See `docs/database-remediation/evidence/JOURNEY-RECONCILIATION-20261215.md`.

## 2026-12-16 evidence
Journey 24 asserts each pending/approved listing transition independently (draft until the owner explicitly publishes; approval never auto-publishes; direct status flips are refused by `gov__cars_publish_guard`). Journey 53 shows a suspended legacy dealer is reinstated without re-onboarding (DI-01). Platform-wide enforcement is unchanged. Local evidence only; not deployed.
