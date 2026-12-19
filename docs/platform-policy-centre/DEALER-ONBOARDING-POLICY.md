# Dealer onboarding policy (stage 2)

## Modes
| Mode | State | Evidence |
|---|---|---|
| Open for applications (`self_onboarding`) | Implemented, enforced at register + `POST /dealer/application` | existing tests |
| Paused (`closed`) | Implemented, enforced at both entry points; existing dealers and pending records untouched | existing tests |
| Invitation only | **Not implemented.** No invitation table, validation, expiry or single-use logic exists. The API rejects `invitation_only` (test added) and the UI shows it as not selectable. | `ownerOnboardingSettings.test.js` |

The owner's instruction was: implement it securely, or keep it unavailable and reject it at the API. It is the latter.

## Authority (owner decision 2)
- `dealer_application_review`: list/inspect applications, request corrections/information. 
- `dealer_application_approve`: approve or reject (a reason is mandatory server-side: approve >= 5 chars, reject >= 10 chars).
- Assigned individually by the verified platform owner through the existing staff-permission API (`PUT /admin/staff/:id/permissions`, owner-only, audited). Held by no role by default, **including admin and superadmin**.
- Independent: approve does not imply review and vice versa. Revocation applies on the next request (permissions are re-read from the database on every request).
- Neither permission touches an approved dealer's inventory or operations; the effective-permission test proves no other permission is added.
- Fails closed: if the onboarding policy store is untrusted, only the verified owner may decide.
- The legacy `dealerDecisionAuthority` setting no longer widens authority (stored value ignored for dealers; removed from the UI). **Behaviour change:** admins who could approve under `admins` can no longer do so until granted the permission. Suspension/reinstatement request workflow is unchanged.

## Not covered
Dealer-side lifecycle tests for pending/rejected/suspended/reinstated operation were not re-derived in this stage (existing suites passed). Browser E2E not run.
