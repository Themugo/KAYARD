# Phase B implementation report: public content and footer management (local only)

Date: 2026-12-16. Scope: local implementation and testing. **No** commit, push, deploy, hosted write, hosted migration or production configuration change. Status of Public Platform Management: **NOT COMPLETE; platform remains NO-GO.**

Labels: VERIFIED = executed with output seen. NOT APPLIED = exists locally only.

## Slice summary

| Slice | Authoritative source | Admin workflow | Public consumer | Authorisation | Tests |
|---|---|---|---|---|---|
| 1 About, How it works | `public_content_documents` (kinds `about`, `how_it_works`) with built-in default = original approved copy | Admin > Public Platform > `?edit=about` / `?edit=how_it_works`: edit, preview, save draft, publish, unpublish | `/about`, `/how-it-works` render published content, else default | `protect + adminOnly + MANAGE_SETTINGS` | Unit, DB journey 54 (41/41), browser journey 55 (30/30) |
| 2 Footer | `public_content_documents` (kind `footer`) | `?edit=footer` | One `PublicFooter` (homepage footer and the About/How it works mini-footer) | same | same |
| 3 Body types | `src/config/vehicleBodyTypes.ts` | n/a (code) | 6 consumers | n/a | `vehicleBodyTypes.test.ts` |
| 4 Onboarding | Settings > Onboarding (`system_settings.onboarding_policy`, owner-only writes) | Settings > Onboarding only; Command Centre tab now a pointer | registration flow (unchanged) | unchanged | `onboardingSingleLocation.test.ts`, updated onboarding test |
| 5 Duplicate keys | investigation only | none | none | none | doc |

## Files changed / added

Backend: `supabase/migrations/20261216100000_public_content_documents.sql` (NOT APPLIED anywhere hosted), `supabase/rollbacks/20261216100000_public_content_documents.down.sql`, `backend/schemas/publicContent.schema.js`, `backend/services/publicContent.service.js`, `backend/routes/publicContentRoutes.js`, `backend/server.js` (mount `/api/public-content`), `backend/routes/adminRoutes.js` (support contact removed from the public config allow-list), `backend/tests/policy/publicConfigAllowList.test.js`.

Frontend: `src/content/{publicContentDefaults.ts, publicContentIcons.tsx, publicContentOptions.ts, usePublicContent.ts}`, `src/components/layout/PublicFooter.tsx`, `src/pages/InfoPages.tsx` (renders from content), `src/pages/admin/{PublicContentEditor.tsx, PublicPlatformManagement.tsx}`, `src/App.tsx` (inline footer replaced), `src/config/publicPlatformRegistry.ts`, `src/config/vehicleBodyTypes.ts` and the six body-type consumers, `src/features/AdminView.tsx`, `src/pages/admin/{AdminSettings.jsx, AdminSettingsOnboarding.jsx}`, `src/styles/dark-theme.generated.css` (regenerated for one new colour class). Removed: `src/hooks/usePublicContact.ts` (the earlier second contact source).

Tests: `src/__tests__/content/publicContent.test.tsx`, `src/__tests__/config/vehicleBodyTypes.test.ts`, `src/__tests__/admin/onboardingSingleLocation.test.ts`, updates to `PublicPlatformManagement.test.tsx` and `AdminSettingsOnboarding.test.jsx`; journeys `ci/db-journeys/54_public_content_cms.mjs`, `55_public_content_browser.mjs` (registered in `run.sh`; 55 is opt-in with `KAYARD_CI_BROWSER=1`).

Docs: the five registers/spec in this folder updated; `SLICE-5-SETTINGS-DUPLICATE-KEYS-INVESTIGATION.md`, `LEGAL-PAGES-INVENTORY-AND-PROPOSAL.md`, `baseline/` (verbatim copies of the original `InfoPages.tsx` and `LegalPage.tsx`).

## Data structures

`public_content_documents(kind PK in about|how_it_works|footer, draft jsonb, draft_revision, published jsonb, published_revision, published_at, published_by, updated_at, updated_by)` and append-only `public_content_revisions(kind, revision, action draft|publish|unpublish, content, actor_id, created_at)`. RLS on, no grants to anon/authenticated, service role only. Content is closed, typed, plain text: no HTML; icons and link targets come from allow-lists; social links must be https on the matching platform host.

## API changes

- Public: `GET /api/public-content/:kind` returns `{success, data}` for the published copy, 404 when nothing is published (client then uses the built-in default). Never returns draft, revision or actor fields (VERIFIED in journey 54).
- Admin: `GET /api/public-content/admin/:kind`, `PUT .../draft` (`expectedRevision` required; 409 on conflict, 422 with field errors), `POST .../publish`, `POST .../unpublish`.
- Removed: `supportEmail` and `supportPhone` from `GET /api/admin/public/config` (the unauthenticated response). They were added during the earlier audit slice and have no other consumer; hosted values are untouched.

## Migration requirements

The admin editors and public publishing need the new tables. **Applying `20261216100000` to hosted requires owner approval and has not been done.** Until applied, the public pages and footer keep working (they fall back to the built-in default because the public route returns 404/an error), and the editors cannot save. Rehearsed only on disposable local databases (257/257 migrations applied in journey runs). Rollback script refuses if any content or revisions exist.

## Controls consolidated

- Footer: five footers existed. Now the homepage footer and the About/How it works mini-footer read the one footer document. Unmounted `components/Footer.tsx` and `components/layout/Footer.tsx` and their branding fields are legacy; **not deleted** (dependency review pending: `AppLayout`/`CustomerLayout` and `App.test.jsx` import them). The auth-page footer (`PremiumAuthShell`) is intentionally minimal and unchanged.
- Support contact: now only in the footer document. Settings > General support fields are legacy.
- About / How it works: one source (previously code-only).
- Body types: one canonical module; each consumer keeps exactly its previous values and order.
- Onboarding policy: one editor location.

## Remaining duplicates / not done

- Two unmounted legacy footer components and the Settings > Branding footer fields remain (inert, documented).
- Settings > General still stores `support_email`/`support_phone` (inert, legacy).
- Six `system_settings`/`platform_config` duplicate keys remain (dead rows; three have diverged values; see Slice 5 doc).
- Body-type inconsistencies preserved on purpose: dealer listings store "Station Wagon" while personal listings store "Wagon"; filters offer "Truck" labelled "Pickup / Commercial" while listings can store "Pickup", so a Truck filter does not match Pickup listings (exact-text backend filter). Fixing these changes stored values or API behaviour and needs an owner decision plus a data plan.
- Legal pages: unchanged, test-locked; proposal only.
- Footer Escrow link: the old footer listed "Escrow Services" twice; the default lists it once (disclosed change). Footer links are now real links (`/?nav=...`) instead of buttons; the browser run confirmed a footer link still opens the auctions view.

## Test results (this session)

See the "Final test results" section appended below by the verification run.

## Browser verification

VERIFIED in real Chromium (Playwright) against a disposable stack (journey 55, 30/30): `/about` and `/how-it-works` default render and no horizontal overflow at 360/768/1280; footer links and legal links; footer has no contact by default; footer link navigation; admin editor draft, live preview, validation error for markup input, publish, visitor isolation from drafts, unpublish back to default; footer contact line appears as a mailto link only after publishing (390px, no overflow). Screenshots: `ci/db-journeys/out/browser55/` in the run output. Limitations: Google Fonts are blocked in the sandbox; the footer logo area looked blank in one 390px screenshot (the logo component is unchanged and is a pre-existing observation; not investigated); onboarding and body-type changes were verified by unit tests only, not in a browser.

## Cache invalidation

VERIFIED over HTTP (journey 54): after publish and after unpublish the public route changes immediately; draft edits do not change the cached public copy. Cache is Redis-or-memory; in production with several instances the in-memory fallback would lag up to 5 minutes (the public route also sends `max-age=60`).

## Owner decisions required

1. Public support email, telephone and address (hosted `support_email` is `support@kayad.space`, the retired domain; the Privacy Policy names `support@kayard.co.ke`). Nothing is published until confirmed.
2. Footer description wording ("Vehicle marketplace · Kenya"), tagline difference with hosted branding ("PREMIUM AUTOMOTIVES MARKETPLACE").
3. Approval to apply migration `20261216100000` to hosted, in a release window.
4. Removal of the duplicated Escrow link (done in the default) and conversion of footer buttons to links.
5. Slice 5: sole-store declaration and retirement of dead rows; whether recorded-only controls are hidden or wired.
6. Body types: Wagon/Station Wagon and Truck/Pickup policy.
7. Legal pages workflow and reviewer; confirm legal contact address.
8. Deletion of the two unmounted legacy footer components after review.
9. Commit/branch approval (nothing committed).

## Final test results (executed this session)

| Suite | Result |
|---|---|
| Frontend `tsc --noEmit` | clean |
| Frontend vitest (full run) | 260 files; 2,300 passed, 1 skipped, 1 failed (an old source-grep test of `App.tsx` footer text; updated to read `PublicFooter.tsx`, then re-run with the theme tests: 34/34 passed). The full suite was not re-run end to end after that one-test edit. |
| Backend Jest (per-directory sweep + 4 top-level files) | all passed except `tests/regression/stage5aRealSchemaPins` (1 failure: it pinned the removed duplicate onboarding mount; test updated to pin the single mount; `tests/regression` re-run: 3,266 passed, 0 failed). 21 rehearsal tests skipped by design. |
| Backend Vitest | 69 passed |
| `npm run test:node` | 34 passed, 0 failed (earlier sessions recorded 27; not investigated) |
| `validate:brand-identity` | OK |
| DB journey 54 (content CMS over HTTP, disposable DB) | 41/41 |
| Browser journey 55 (Chromium, disposable stack) | 30/30 |
| Migration rehearsal (scratch DB) | applies, re-applies idempotently; rollback refuses when content exists, drops cleanly when empty |
| Full disposable-DB journey suite (all journeys) | NOT re-run this session after Phase B; only 54 and 55 were run |

## Phase B.1 (2026-12-16/17): verification, reconciliation and completion — still local only, **NO-GO**

### What changed after Phase B
- **Slice 3 (body types), completed.** Identifiers and display are separate. `Wagon` and `Station Wagon` are synonyms (enabled): one display label "Station Wagon"; search filters (`/api/cars`, `/api/search`, saved-search matching, client filters) match both; stored values are never rewritten. `Truck`/`Pickup` stay separate (group defined, disabled; owner decision D-07). Backend `backend/utils/bodyTypeAliases.js`, frontend `src/config/vehicleBodyTypes.ts`, kept identical by a contract test. Journey 56 verifies the API behaviour on a database holding legacy values.
- **Footer.** One destination can be linked only once (schema rule + test). Defaults changed only by disclosed removals (D-03). The custom-logo visibility problem was reproduced with a hosted-like logo and fixed (white plate). Legacy footer fields in Settings > Branding and support fields in Settings > General now carry notices pointing to the canonical editor; they are not removed.
- **Slice 4 (onboarding),** verified in a real browser (journey 57): single editable control, Command Centre pointer only, exact one-time-approval statement.
- **Defects found and fixed during verification:** homepage crash when a listing's `images` is not an array (PPM-24), non-idempotent rollback script (PPM-20), nine stale validators/tests (PPM-21).
- **Defects found, not fixed:** Petrol/Gasoline filter (PPM-15), 13 pre-existing failing validators (PPM-23).

### Investigations (read-only on hosted)
- Six settings pairs: no consumers of the `system_settings` copies anywhere; canonical source `platform_config` (SLICE-5 doc, updated).
- Hosted has `kayard_append_only_guard()`; public content tables are absent (migration unapplied).

### Final results
See IMPLEMENTATION-AND-TEST-REPORT.md (Phase B.1 section) and PHASE-B1-ACCEPTANCE-MATRIX.md. New documents: PHASE-B1-ACCEPTANCE-AUDIT.md, MIGRATION-SAFETY-REPORT-20261216100000.md, OWNER-DECISION-REGISTER.md.
