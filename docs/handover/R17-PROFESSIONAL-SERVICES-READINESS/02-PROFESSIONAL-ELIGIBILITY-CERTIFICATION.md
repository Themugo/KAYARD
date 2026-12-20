# 02 — Professional Eligibility Certification (R17 Phase 1)

**Rule certified:** a user may be assigned inspection work only if they hold an `approved`, unexpired *inspector* professional profile; garage repair work only with an `approved`, unexpired *mechanic* profile, and only through a role that performs that profession for that business model. Eligibility is re-checked **at the moment of assignment**, not at invite time.

Single definition: SQL `kayard_professional_valid(user, profession)` (profile `approved` AND `expires_at` NULL or future); JS mirror `backend/professionals/standing.js`.

## Assignment-path register (every writer of an assignee)

| # | Route / function | Caller identity | Required permission | Eligibility check | Database enforcement | Tenant scope | Audit event | Test coverage |
|---|---|---|---|---|---|---|---|---|
| 1 | `kayard_org_booking_assign` (RPC; called from organization service for inspection bookings) | business member | `bookings.assign` (owner/admin/manager) | confirmed+active+available member, performing role, `kayard_professional_valid(inspector)`, branch active; else `ORG_PROFESSIONAL_NOT_VERIFIED` / `ORG_INVALID_INSPECTOR` | the function itself + trigger `trg_inspection_bookings_assignee_guard` | provider id taken from caller's membership; foreign staff refused | booking status event + org audit row | journey 51, 52 (P1–P7, T1–T4, D1–D7); jest `inspection` |
| 2 | `workforceService.assertStaffAssignable` (booking assignment via workforce API) | business member | assign permission; role must perform the profession (R17 addition) | JS standing check → `PROF_NOT_VERIFIED` (409) | same trigger as #1 | provider scoped | booking history | jest `automotiveWiring`, `r17CapacityAndPrivacy` |
| 3 | `bookingService.createBooking` with customer-supplied `staffId` | **customer** | authenticated customer | **R17 FIX:** previously none. Now requires lifecycle ACTIVE, canonical model, member confirmed/active/available, performing role, valid profile | trigger on INSERT (D4) | provider/staff must belong together | booking created event | jest `r17CapacityAndPrivacy` (mutation-checked), journey 52 D4 |
| 4 | `legacyCompatibilityController.assign` (`vehicle_inspections.inspector_id`, legacy admin/inspection route) | admin / superadmin only (403 otherwise) | role check; request must be in `requested` state | inspector must own an ACTIVE verified provider AND `hasValidProfessional(inspector)` (409 `PROF_NOT_VERIFIED`) | none on `vehicle_inspections` (legacy table) — **documented residual**: no DB trigger on legacy table | legacy; not provider-tenant based | legacy status change | jest `automotiveWiring` |
| 5 | `kayard_garage_job_act` (garage job-card assignment) | business member | garage assign permission | `kayard__garage_assignable(staff, provider, kind)`: confirmed, performing role (mechanic/technician), `kayard_professional_valid(mechanic)` | function + trigger `trg_garage_job_cards_assignee_guard` | provider scoped | `garage_job_events` | journey 49, 52 (G1–G6, D8–D9), `garagePortals` |
| 6 | `kayard_garage_request_create` | customer | authenticated | **R17:** refused with `GARAGE_NO_CAPACITY` when the garage has zero eligible mechanics (ongoing work is not auto-cancelled); idempotent replay still returned | function | provider id | request event | journey 52 G1–G4 |
| 7 | Direct SQL / PostgREST write to `inspection_bookings.assigned_staff_id` or `garage_job_cards.assigned_staff_id` | any DB role | n/a | trigger refuses ineligible assignee on INSERT and on UPDATE OF `assigned_staff_id` only | **BEFORE triggers (R17 defence in depth)** | n/a | n/a | journey 52 D1–D9 |
| 8 | `inspectionBusinessCenter/services/engineerService.js` | business member | read | none needed — **audited: only reads** (`find` filters), no assignee writes | n/a | n/a | n/a | code audit |
| 9 | `reportService.js`, `reportReviewService.js`, dashboard/analytics services | various | read | none needed — **audited: only read** `assigned_staff_id` | n/a | n/a | n/a | code audit |
| 10 | Garage-organization branch/membership removal function (clears `assigned_staff_id` and returns booking to `confirmed`) | owner/admin | membership permission | not an assignment (it unassigns) | existing | provider | status event | existing journeys |

Audit method: `grep` of every `assigned_staff_id` / `inspector_id` writer in `backend/` (non-test) and every migration `UPDATE ... assigned_staff_id`. No path outside the table above writes an assignee.

## Lifecycle cases (14)

| # | Case | Expected | Evidence |
|---|---|---|---|
| 1 | Valid approved inspector assigned | allowed | journey 52 P1 |
| 2 | Pending profile | refused `ORG_PROFESSIONAL_NOT_VERIFIED` | journey 51 |
| 3 | Rejected profile | refused | journey 51 |
| 4 | Suspended profile | refused; existing work stays visible | journey 52 P3/D6/D7 |
| 5 | Revoked profile | refused; history intact; listed in attention view | journey 52 P3, P4 |
| 6 | Expired profile | refused; listed with reason `expired` | journey 52 P6 |
| 7 | Renewed profile (re-approved with a future `expires_at`) | eligible again — eligibility is purely state-based, so renewal = case 1. **PARTIAL:** no dedicated renew-after-expiry assertion; I4 (approved, unexpired) and I8 (expired) bracket it | journey 51 I4/I8 |
| 8 | Membership revoked | assignee loses access immediately | journey 52 P7 |
| 9 | Wrong role (finance/dispatcher) with approved profile | refused | journey 52 D2 |
| 10 | Member of another business | refused | journey 52 D3 |
| 11 | Customer-supplied unverified `staffId` | refused (R17 fix) | jest + D4 |
| 12 | Garage mechanic without approved profile | refused | journey 52 D8 |
| 13 | Garage service adviser | refused (role does not perform repairs) | journey 52 D9 |
| 14 | Direct database write bypassing the API | refused by trigger | journey 52 D1–D9 |

## Ineligible-after-assignment policy (history is never erased)

* The assignment row, booking and events are **left exactly as they were**. Nothing is cancelled or reassigned automatically.
* The ex-assignee can no longer *execute* (profile/membership checks apply at access time).
* Unrelated updates to the booking (status, notes) still work; only **(re)assigning to an ineligible user** is refused (D6/D7).
* `kayard_assignments_needing_attention()` (service_role only) lists active work whose assignee is ineligible, with reason (`revoked`, `suspended`, `expired`, `membership`, …) so an admin/business can reassign. Verified P4/P5.

## Honest limitations
* No scheduled job expires profiles; expiry is evaluated when read/assigned.
* Legacy `vehicle_inspections` has no DB-level guard (path 4); it is JS-gated only.
* Service-category match is enforced at garage *request creation*, not at assignment.
