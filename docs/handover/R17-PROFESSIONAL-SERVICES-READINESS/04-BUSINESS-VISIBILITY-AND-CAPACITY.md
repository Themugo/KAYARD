# 04 — Business Visibility vs Operational Capacity (R17 Phase 4)

**Owner policy implemented:** a verified, active business with zero verified professionals **stays publicly visible** but must **not appear operationally available**, and cannot take new work.

| Concept | Definition | Single source |
|---|---|---|
| Visibility (public eligibility) | `status='active'` ∧ `verification_status='verified'` ∧ `lifecycle_stage='ACTIVE'` ∧ canonical `business_type` | `isEligibleProviderRow` (JS) = nearby SQL `WHERE` |
| Capacity | count of members assignable *right now* (confirmed, active, available, approved & unbanned account, performing role for the business model, approved **unexpired** profile, branch active) | SQL `kayard_provider_capacity(provider)`; bulk `kayard_provider_capacities(uuid[])`; JS `backend/professionals/capacity.js` |

No second implementation: search/profile/slots/booking/garage-request all go through that one function. The JS consumer **fails closed** (RPC error ⇒ nobody advertised as available).

## Behaviour matrix
| Surface | Zero capacity | Capacity > 0 |
|---|---|---|
| Public search / nearby | listed, `acceptingAssignments:false` (boolean only) | listed, `true` |
| Public profile | listed with fixed sentence (no counts, no names) | normal |
| Slots | none; explicit code | normal |
| `createBooking` | 409 `PROVIDER_NO_CAPACITY` before slot/payment | proceeds |
| Garage request create | 409 `GARAGE_NO_CAPACITY`; idempotent replay of an earlier request still returned | proceeds |
| Business's own view (`getOrganization.capacity`) | amber banner "not accepting new work" (verified owners/members only) | none; counts shown only to the business |
| Ongoing work | untouched | — |

Not capacity-gated: roadside **recovery** requests (recovery operators deferred — Stage E).

## Evidence
Journey 52: C0, N1, G1–G4. Jest `r17CapacityAndPrivacy` (22 tests, mutation-checked incl. fail-closed, single-call-per-page, lifecycle refusal). Vitest `garagePortals` banner test (shown at 0, hidden at 2).
Public payload exposes only a boolean — never the number of professionals.
