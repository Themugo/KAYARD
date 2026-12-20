# 12 — Change Ledger (R17 vs the R16B archive)

Method: the R16B archive (SHA-256 `16015b2e…35da8f`, verified) was extracted to a separate directory and compared file-by-file with this tree (`diff -rq`, excluding `node_modules`, build output, run output). Raw result: `evidence/diff-vs-r16b-archive.txt` (+ this docs folder). No R16B migration was modified.

## New
* `supabase/migrations/20261203100000_provider_capacity_and_nearby_reconciliation.sql` (+ guarded rollback `supabase/rollback/…rollback.sql`): `kayard_provider_capacity`, `kayard_provider_capacities`, reconciled `kayard_find_nearby_inspection_providers`, `kayard_assignments_needing_attention`, assignee-guard triggers (bookings, garage job cards), capacity gate in garage request create.
* `backend/professionals/capacity.js` (single JS consumer, fails closed).
* Tests: `backend/tests/inspection/r17CapacityAndPrivacy.test.js`, `r17Notifications.test.js`; journey `52_r17_capacity_nearby_and_isolation.mjs`; `r17_snapshot_rehearsal.sh`, `r17_snapshot_mechanism_test.sh`.
## Modified
* Backend: `providerService`, `providerDiscoveryService`, `bookingService` (createBooking eligibility gate), `workforceService` (role check), `organizationService` (`capacity` in owner view), `garageService` (no-capacity), `professionalService` + `adminProfessionalRoutes` (notifications), `openapi.yaml` (28 undocumented routes + attention route).
* Frontend: `ProviderCard`, `ProviderProfilePage`, `types/inspection.ts`, `professionalApi.ts`, `organizationApi.ts`, `OrganizationWorkspace` (banner), `AdminProfessionalVerification`.
* `src/styles/dark-theme.generated.css` regenerated (`node scripts/generate-dark-theme.mjs`) because the capacity banner added colour classes; found by the full Vitest run (`darkThemeLayer`), fixed, re-verified.
* `backend/tests/regression/stage5f16BookingServiceBranch.test.js`: fixture updated to a canonical ACTIVE business and capacity mocked — the full Jest sweep showed 2 genuine failures caused by the new `createBooking` eligibility/capacity gate (old fixture lacked `lifecycle_stage`/`business_type`). Fixed (test, not product), 13/13.
* Capacity UI colours (`ProviderCard`, `ProviderProfilePage`, `OrganizationWorkspace`) changed from off-palette amber/`#92400E` to the approved warning tokens (`#FFFAEB`/`#FEDF89`/`#7A2E0E`) after `validate-brand-palette-convergence` failed on them; dark-theme layer regenerated again; re-verified (validator PASS, tsc, 77 frontend tests).
* Tests updated: `automotiveWiring`, `ProviderCardBusinessModel`, `garagePortals`.
* Scripts: `r16b-optional-backfill-legacy-inspectors.sql` (draft-only, confirmed), `r16_full_rehearsal.sh` (adds M4; snapshot mode retired), `run.sh` (registers journey 52).
## Defects found and fixed during R17
1. `createBooking` accepted a customer-supplied `staffId` with no eligibility gate (assignment bypass).
2. `createBooking` lacked lifecycle/canonical eligibility that discovery enforced.
3. Garage request creation had no capacity gate.
4. Backfill script auto-approved legacy professionals (violated owner decision) — rewritten.
5. Migration-1 rollback truncated; garage guard trigger argument order (caught by journey D9).
## Superseded statements in R16/R16B docs
R16B docs 13 and 20 describing backfill-created *approved* profiles; R16B doc 19 listing 28 undocumented routes (now documented).
