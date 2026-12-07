# Governance Slice 3 — Private draft inventory for unapproved dealers

Status: implemented and tested LOCALLY. Nothing applied to hosted. Not committed. Stops here for approval before Slice 4.
Evidence labels: LOCAL-DB, LOCAL-RUN (live stack on :5055), CODE-READ, HOSTED-READ-ONLY, NOT-VERIFIED.

## 1. What changed (behaviour)
Gate 1 decision: *unapproved dealers may create/edit private draft inventory (never public; approval must not auto-publish drafts); publishing stays a separate capability.*

| Rule | Where it is enforced |
|---|---|
| A dealer who is pending / under review / has not submitted can create, edit and delete **private drafts** only (`status='draft'`). | `middleware/dealerVerification.js` (`req.draftOnly`), `carController.createCar` |
| Rejected / suspended verification, or a suspended / banned / deactivated account, gets **no** draft access. | same middleware (`draftInventoryAllowed`) |
| Edit/delete through the dealer workspace is allowed only while the target is that dealer's **own draft**; any other status stays refused until approval. | `draftTargetAllowed` (reads the car) |
| A draft costs no plan capacity and no listing count; both are applied when the owner publishes. | `createCar` (draft mode), `publishDealerDraft` |
| An approved dealer may also *choose* to save a draft (`saveAsDraft`). | `validation/car.schema.js`, `createCar` |
| **Approval never publishes a draft.** The only automatic release on approval touches legacy `pending` rows. | `dealerApproval.service.js` (unchanged, pinned by a test) + database rule R2 |
| A draft is published **only by its owner**, via the existing `PATCH /api/dealer/cars/:id/publish`, which now routes drafts to `gov_publish_listing` (one transaction, audited, idempotent). Paused (`hidden`) listings keep using the existing lifecycle RPC. | `dealerListingSale.service.js` |
| Admin moderation cannot approve or hide a draft (409). | `utils/carModerationGuard.js` |
| `POST /api/cars/:id/click` and `/favorite` no longer answer for drafts/hidden/deleted cars (404, no counter change) — they previously confirmed existence and moved counters. | `routes/carRoutes.js` (`requirePublicListing`) |
| Dealer dashboard: banner and hints say drafts are private; Publish is hidden for a dealer still pending (shows "publishing opens after approval"); Mark sold is hidden on drafts. | `DealerDashboard.tsx`, `DealerAccountStatus.tsx` |

Database backstop (migration `20261213100000`), true for **every** code path that writes `cars`:
* **R1** a dealer-owned car may *enter* `available/reserved/sold` from a non-public state (or on insert) only if `gov__dealer_may_publish(owner)` (role dealer, `access_state='active'`, `users.status='approved'`).
* **R2** a dealer-owned car may leave `draft` for a public status only inside `gov_publish_listing` (transaction-local flag, cleared right after the single write).
* **R3** a dealer-owned draft cannot be promoted or carry a non-`none`/`draft` auction status.
* `gov_publish_listing(owner, car)`: owner-only, must be `draft`, owner must be approved and active, minimum details (title, brand, model, year, price>0, ≥1 photo), writes `audit_logs` (`listing_published`), idempotent. Not executable by `anon`/`authenticated`.
* Existing rows are not touched; non-dealer owners (personal sellers, staff) are not affected.

## 2. Files
See `CHANGED-FILES-SLICE3-20261213.txt` (6 new code/test files, 8 product files modified, 7 tests updated).

## 3. Database changes
Local only: `20261213100000_gov_slice3_private_draft_inventory.sql` (3 functions, 1 trigger on `cars`, 1 `NOTIFY pgrst`). Rollback `supabase/rollbacks/20261213100000_…down.sql` verified: two rollback/re-apply cycles, tests green after each. Drafts created meanwhile stay `draft` (non-public) after a rollback.

HOSTED-READ-ONLY compatibility check (no write): hosted `cars_status_check` already allows `draft`; the `cars` and `audit_logs` columns the migration uses exist; hosted `cars` has 2 rows, both `available` (the guard only judges *new* inserts/transitions); governance E1 (`users.access_state`) is applied. **The Slice 3 migration is NOT applied to hosted and needs your separate approval.**

## 4. Tests and exact results
| Suite | Evidence | Result |
|---|---|---|
| `supabase/tests/gov_slice3_private_draft_inventory.test.sql` (24 checks) | LOCAL-DB | **24/24 PASS** (`SLICE3-sql-output.txt`) |
| `backend/tests/journeys/dealerDraftInventorySlice3.live.mjs` (leak + lifecycle journey) | LOCAL-RUN | **38/38 PASS** (`SLICE3-live-output.txt`) |
| `backend/tests/regression/privateDraftInventory.test.js` (new) | LOCAL-RUN | **19/19 PASS** |
| Related Jest: dealerAccessGate, stage1ListingWriteBoundaries, stage5aSellerSelfPublication, personalListingNoApprovalGate, dealerApprovalReleasesHeldListings, dealerApprovalWorkflow, carModerationGuard and 11 other dealer/listing suites | LOCAL-RUN | PASS (privateDraftInventory 19, onboardingFlow 36 after updating 5 tests that encoded the old "pending dealer is blocked" rule to the draft-only rule, carModerationGuard incl. draft case; 3 suites / 61 tests in the final re-run) |
| Full backend Jest | LOCAL-RUN | Chunked run (stack stopped to avoid OOM): 283 suites, 4,636 tests, 4,588 passed, 27 failed. Failures: onboardingFlow (old rule, FIXED and re-run 36/36) and 9 suites failing ENOENT on k8s/ and runbooks/ files that the partial test tree lacks (environmental, none touch this slice). The opt-in `listingRealSchema` rehearsal is skipped (needs REHEARSAL_PG). The full suite was not re-run end to end after the onboardingFlow fix; only that suite and the related set were re-run. Evidence: `SLICE3-jest-regression-output.txt` |
| Vitest `src/__tests__/pages/dealer` (27 files incl. new `DealerDraftInventory`) | LOCAL-RUN | **227/227 PASS** |
| `tsc --noEmit` | LOCAL-RUN | exit 0, no errors |
| Governance regression SQL: gov_e1 58/58, gov_slice1 11/11, gov_slice2 26/26 | LOCAL-DB | all PASS after Slice 3 |
| Live journeys re-run after Slice 3: dealerApplicationSlice2 18/18, dealerQueueF1 7/7, dealerStaffE1 59/59, adminGovernance 37/37, accountEnforcement 19/19, adManager 43/43, featuredCampaigns 34/34, ownershipTransfer 38/38, registrationMatrix 79/79, roleMatrix 3/3, coreOperations 30/30, coreJourney 127/127, featuredVehicles 65/65, idorBuyerSide 28/28, publicSurface 30/30 | LOCAL-RUN | all PASS |

### What the leak test proves (and its limits)
Three viewers (anonymous, a signed-in buyer, another dealer) × 13 query shapes on `/api/cars` (incl. `?status=draft`, `?status=all`, `?vin=`, `?dealer=`), the detail / price-history / insights / valuation reads for every draft id, click and favourite counters, favourite/bid/chat writes, and a sweep of **497 parameter-free GET routes + 7 extra (504 paths, 1,008 requests)** (sitemaps, featured campaigns, dealer profile, reviews) as anonymous and buyer with search/dealer parameters: none returns a draft id, draft title marker or draft VIN. A positive control proves the scan can see listings (the published control car is found by the same search and the sweep saw 125 HTTP-200 responses). The same checks are repeated **after approval** and the draft is still invisible; it becomes public only after the owner's explicit publish.
Limits: the sweep covers parameter-free GETs and the specific parameterised reads listed; routes needing a path id that I did not enumerate (for example auction-by-id, other dealers' storefront variants) are covered by code review of `status='available'` filters, not by this scan — NOT-VERIFIED beyond that. Cloudinary is stubbed locally, so image upload to the CDN is not exercised.

## 5. Security implications
* Loosens exactly one gate (unapproved dealers may *write* private rows); public exposure is closed in three independent layers: route/service (draft forced), `requirePublicListing` on public reads, and the database trigger (R1–R3).
* Found and closed: click/favourite endpoints leaked existence and accepted writes for non-public cars.
* Found and closed: admin moderation "approve" on a draft would have published it (now 409; the database would also have refused it).
* Defence in depth: even a service-role write or a bulk status route cannot publish a draft or let an unapproved dealer publish.
* `gov_publish_listing` and `gov__dealer_may_publish` are not callable by `anon`/`authenticated` (checked in SQL test S3-23).

## 6. Existing tests whose expectations changed (intentionally)
These encoded the *old* rule "a pending dealer cannot create a listing at all"; they now assert "creates a private draft, nothing public": `dealerAccessGate` (1 test rewritten, 6 added), `coreOperations` J8-01, `coreJourney` J2-02/J2-14 (now use a real multipart upload). Fixtures that inserted a **public** car for an unapproved dealer directly in SQL (`coreOperations.addCar`) now pause the guard trigger for that one insert, because that state can no longer arise in production. `stage1ListingWriteBoundaries` / `stage5aSellerSelfPublication` mocks now also answer `gov_publish_listing` (drafts publish through it). No assertion about *approved* dealers was loosened.

## 7. Limitations / risks
1. **Plan-capacity race:** capacity is checked in the application just before `gov_publish_listing`; two simultaneous publishes of different drafts at exactly the plan limit could both pass. Not closed in the database.
2. **Legacy `pending` listings** (held while the dealer was unapproved, an older design) are still released automatically on approval; they are not drafts. No new `pending` rows are created by the dealer path.
3. **Mark-as-sold from draft** is refused (explicit publish needed first). Duplicate listing (`POST /api/dealer/cars/:id/duplicate`) of a draft by a pending dealer is refused by the middleware allow-list.
4. Draft **auction / promotion** setup stays blocked until publish (R3); the dealer auction routes also still require an approved dealer.
5. Verification requirements "before publishing" (government ID, physical address) are Slice 5; today `gov_publish_listing` checks approval + minimum listing details only.
6. `users.status` remains the authority for "approved" in the database rule; it is the governance-synchronised projection. On hosted, governance E1 is applied but the backfill has not run, so `users.status` is still the legacy value — consistent.
7. Lifecycle events table (`dealer_listing_lifecycle_events`) does not get a row for a draft publish; the audit trail is `audit_logs` (`listing_published`) plus the request audit.

## 8. Rollback
Database: `supabase/rollbacks/20261213100000_gov_slice3_private_draft_inventory.down.sql`. Code: revert the 8 product files (listed in the manifest); tests revert with them. Drafts already created remain `draft` rows.

## 9. Remaining work
Slice 4 admin review queue (one business per row; exclude drafts/withdrawn/superseded; "withdrawn" label) · 5 progressive verification (ID/address "before publishing") · 6 policy centre · 7 owner rights (owner-only withdraw/reset/resubmit/deletion; remove admin hard-delete for all roles; admin `reset` still exists) · 8 certification. Separate approvals still needed for hosted: Slice 2 migration (`20261212100000`), Slice 3 migration (`20261213100000`), running any backfill (`gov_backfill_*`), and the deploy of this code.
