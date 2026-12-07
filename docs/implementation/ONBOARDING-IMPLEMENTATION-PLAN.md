# Onboarding Implementation Plan (awaiting approval)

## Decisions required before building
| ID | Decision | Recommendation |
|---|---|---|
| P-1 | Hosted `dealerOnboardingMode` is `approval_required` but code treats it as self-onboarding. Which preset is intended at launch? | Open registration + publish after approval (matches today's enforcement). |
| P-2 | Phone matching: block or flag? | Flag only. |
| P-3 | Reset as `withdrawn` + new draft, or a separate state? | withdrawn + new draft. |
| P-4 | Launch document requirements. | Gov ID + address before publish; phone verification before auctions/finance. |
| P-5 | File-upload documents (storage, malware scan, retention). | Phase 2; launch with structured entries. |
| P-6 | Deletion: anonymise by default; retention periods for finance/disputes/security records. | Anonymise; retention table needs your legal input. |
| P-7 | Second reviewer for ban-lift; break-glass authority; admin lockout/unlock. | Second Super Admin; defer break-glass. |
| P-8 | Admin hard-delete: remove for dealers only or all roles. | Remove for all roles; replace with owner-initiated deletion. |
| P-9 | Re-auth method (password re-entry vs recent-login window). | Password re-entry within 10 minutes. |

## Order (each slice ends with tests and a changed-files list)
1. G1 Remove/restrict `DELETE /api/admin/users/:id` (needs P-8).
2. C0 Fix E1 backfill (never submitted => draft); migration + rollback; local test.
3. C1 `policy_versions` + activation function + v3 schema + v2 compatibility; service `policyService` and `GET /api/policy/effective`.
4. C2 Application lifecycle: `withdrawn`, `superseded`, `submit_application()` SQL function with lock, revision numbers, partial unique index on business.
5. C3 Owner-only withdraw / reset / resubmit endpoints; admin correction request with structured reasons.
6. C4 Owner deletion request + anonymisation + session revocation (needs P-6).
7. C5 Wire `requireAdminPermission` to all admin writes; last-Super-Admin guard; re-auth middleware.
8. C6 Notification outbox with states queued / provider_accepted / failed / delivered and in-app fallback.
9. D1 Policy centre UI: 8 sections, preset selector, impact summary, history; remove dead controls (C-4, C-5, C-7, C-11).
10. D2 Review queue by state; Users/Dealers one row per business.
11. E Dealer dashboard progressive onboarding and restriction explanations.
12. F Test matrix, browser tests at 320/360/390/430/tablet/desktop, certification evidence.
Hosted: a separate migration register and runbook; nothing applied without your explicit approval (hosted is 123 migrations behind, HOSTED-READ).

## Rollback
Every migration ships a `.down.sql` tested apply, rollback, re-apply on a scratch DB with row counts compared (as done for E1).
