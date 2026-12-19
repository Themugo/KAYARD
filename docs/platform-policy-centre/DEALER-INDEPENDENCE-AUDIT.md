# Dealer independence audit (2026-12-18)

Rule: a dealer is approved ONCE at onboarding. After that, listing, editing, staff and day-to-day business need no admin approval. Platform fraud/safety enforcement and suspension remain.

## Traced in code (read, then covered by existing or new tests)
| Step | Gate found | Verdict |
|---|---|---|
| Register / apply | Onboarding mode (open / approval required / paused), email verified, paperwork per policy | one-time, as intended |
| Approval decision | `dealer_application_approve` permission or the owner; reason required | one-time |
| Pending dealer | private drafts only; profile; no publish | as intended |
| Approved dealer lists | `createCar` publishes directly when users.status=approved, access active, verification approved or none, not suspended; DB guard `gov__dealer_may_publish` uses the same rule | no per-listing approval |
| Draft -> public | owner presses Publish (`gov_publish_listing`); no admin step | as intended |
| Subscription | default FREE; only applies if the owner switches "subscription required" on | no gate by default |
| Staff invite / accept | `canManageTeam` + dealership operationally approved; staff join with a personal account; no admin step | no admin approval |
| Staff list / edit / delete | delegated to the dealer identity (`dealerWorkspaceAccess`) | no admin approval |
| Suspension / rejection | blocks the dealer until reinstated | platform enforcement, kept |

## Defects found and fixed in this pass
1. The dealer approval notification told dealers "your listings are published according to the platform's listing review process". It now says they can publish, add staff and run the dealership themselves, and that KAYARD.KE does not approve individual listings or team changes. (A stale code comment saying each listing must pass moderation was corrected.)
2. If an approved dealer's approval could not be re-confirmed from the database at that instant, the listing was saved as a draft with the message "publishable once your dealership is approved" (wrong). Responses now carry `draftReason` = `chosen` | `unconfirmed` | `awaiting_approval` with an accurate message each.
3. Dealer dashboard caption "N pending review" -> "N on hold".

## Hosted database (read-only SELECT, no writes)
- 3 dealer accounts: 2 approved and consistent (user approved + access active + dealers.approved + verification approved); 1 pending with no verification submitted. No approval-sync mismatches that would block a dealer.
- Persisted onboarding policy: listingModeration `auto_publish`; dealerOnboardingMode `approval_required`; dealerDecisionAuthority `admins` (now superseded: only the owner or a delegated approver decides).
- Paperwork policy: nothing required (physical address, phone verification and business registration enabled but optional).
- Publish guard trigger and `gov__dealer_may_publish` read and compared with the application rule: identical conditions.

## NOT verified
- No end-to-end run with a real dealer against a real backend and database (register -> approve -> list -> invite staff -> staff lists). Journeys (`*.live.mjs`) need credentials.
- Browser E2E of the dealer screens.
- Listing creation via the bulk, auction-conversion and wholesale routes was not individually re-audited for parity.
- A sold-listing or live-auction lock is platform integrity enforcement and was left as is.
