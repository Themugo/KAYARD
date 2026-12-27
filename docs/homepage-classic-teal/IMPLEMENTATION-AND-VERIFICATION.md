# KAYARD.KE — Classic Teal homepage upgrade
**27 December 2026 | Local implementation checkpoint | PARTIALLY CERTIFIED — release gate remains closed**

## Source and scope
Based on the latest consolidated Support redesign ZIP, not the original AS-01 snapshot. The prior Auto Services, escrow, Support and unrelated marketplace work remains included. The original uploaded design and implementation instructions are preserved in this directory as DESIGN-REFERENCE.webp and OWNER-REQUIREMENTS.md. No Git operations, deployment, real partner publication, or hosted database changes were performed.

## Implementation
- Central Classic Teal public identity tokens: ocean teal, primary teal, restrained turquoise, surface, fields, ink, muted text, border, focus, elevation, radius, spacing and theme-aware palette. Kept existing light/dark preference authority. Applied palette to homepage and shared branding/footer surfaces while leaving approved other module layouts intact.
- Navbar: existing destinations, account gates, mobile dock/drawer and configured navigation preserved. The built-in logo uses the existing transparent dark lockup when appropriate; custom uploaded assets retain the existing contrast safeguard. No logo was drawn, modified, recoloured or replaced.
- Hero: existing PremiumHero and catalogue/campaign selection retained. Actual selected listing photo, title, exact compact price, genuine seller/location data when supplied, and listing action remain for that record. Feathered transition, rounded edges, compact desktop composition, controls and visible mobile CTAs. Mobile caption sits beneath image frame. In accordance with the new owner brief, historical illustrative showcase configuration is preserved but inactive on homepage, and admin editor marks it accordingly. An honest empty/error state is used if real inventory is unavailable. No fabricated inventory or stock car added.
- Quick actions: four consistent card surfaces with existing callbacks. Category navigation relocated above inventory on the right of the filter panel. Existing typeable body filter is now the Other vehicle types control in that strip, not duplicated inside desktop/mobile filters. Existing body values, manual typing and live facets remain supported. Location appears beside make/model; price, year, mileage, fuel, transmission, condition, colour, seller and auction filters retained. Show vehicles uses the existing live query semantics; reset clears filters.
- Catalogue: desktop sidebar width reduced to make room for up to four requested columns; existing configured layouts, grid/list, sorting, page size, pagination, count, listing and seller interactions preserved. Narrow result area uses one full-width card below 390px, then two where space permits. Narrow one-column results retain direct contact and details buttons. Real loaded card imagery and per-record data remain unchanged.
- Existing featured picks, inspection and seller calls to action were deliberately preserved (the reference is compact, but removal of existing working discovery routes was not authorized). Partner strip is before shared footer and after these sections. Footer retains CMS links, contacts, socials and legal destinations, with compact columns on home and Classic Teal surface.

## Partner content architecture and safety
One additional partners document kind uses existing public_content_documents and public_content_revisions workflow. Access is through existing /api/public-content endpoints and Public Platform Management > Homepage partner strip. Editor supports enable/disable, heading, mobile/desktop visibility, add/edit/remove, upload, optional website, order, per-entry inclusion, preview, draft save and explicit publication. Authoritative timestamps set on server. No partner configured or published by default.

API validates closed shapes, unique IDs, lengths, integer order, HTTPS public-domain-style URLs (no credentials, ports, local hosts, scripts or arbitrary logo URLs), PNG/JPEG/WebP signatures and 1 MB/file limit. It validates managed asset existence on draft/publish, checks expected draft revision on save/publish and reuses MANAGE_SETTINGS permission and admin guard. Public GET returns only enabled published entries, no draft records or admin timestamps. Logo bytes served publicly only when referenced by current published snapshot, with no-store and nosniff. Admin previews retrieve authorized logo bytes via authenticated blob requests; uploading does not publish a logo.

Migration 20261227160000_homepage_partners.sql extends existing kind constraint and seeds a blank registry row. Existing system_settings table is public-readable via RLS; it is not safe for private uploaded draft bytes. A minimal server-only content-addressed logo table stores validated image bytes, has RLS enabled and no public/anon/authenticated grants. Guarded rollback refuses to discard content, assets or revision history. No existing policy or payment architecture changed. Migration not applied; a local PostgreSQL/Supabase replay is mandatory before publishing. Physical deletion of historical unreferenced logo assets is intentionally deferred to a retention policy; public access is revoked when no longer in published snapshot. The inherited document write/revision/audit sequence is not a single database transaction; verify failure recovery and concurrent admin actions in local DB integration tests before release.

## Actual verification
Toolchain limitation: declared Node >=22.22.2 <23; this workspace provided Node 24.24.0 and the preserved installed dependency tree. Recheck results with declared Node version in Claude Code.
- Final frontend regression: **281/281 files passed, 2,476 tests passed, 1 skipped, 0 failed.** Focused editor and phone grid tests: 17 passed; prior focused homepage tests: 77 passed. A full run during the intentional breakpoint edit read old module code alongside new assertions and failed that threshold assertion; the final run is authoritative.
- Relevant backend Jest tests: **8 suites, 116 passed** (homepage partner lifecycle, branding, public configuration, governance and public listing cache). Three partner tests use actual isolated Express route/upload middleware with database and authorization fixtures; these do not certify actual Supabase RLS or hosted roles.
- Full backend npm test: terminated (Killed) during Jest; no count available; follow-on Vitest/node not run by that command. Backend-wide certification not claimed.
- Typecheck: pass. Configured lint: pass (script is tsc --noEmit). Production Vite build: pass, existing large-chunk performance warning remains.
- Static database preflight: pass; 281 migration versions, 8/8 contract alignment, no duplicate table creators.
- Structural validators: homepage convergence passed; responsive polish 9/9; homepage-design passed; admin-logo-identity 12/12; navigation-convergence 43/43. Three older validators fail identically on the untouched baseline: compact layout 10/11 (page journey navigation), theme convergence 11/13 (Support shared hero and public inspections lane), public-facing convergence 35/36 (support entry). These were not silenced or changed.
- Browser certification BLOCKED: local Chromium launcher exists but underlying /usr/lib/chromium/chromium missing; Playwright exited with code 127. No genuine screenshot or runtime viewport verification produced. Network-isolated fixture audit script supplied for retry. Not a live deployed site check.
- Actual local PostgreSQL integration BLOCKED: no runnable PostgreSQL executable/service in environment. No RLS enforcement or migration apply/rollback claimed. Test server role enforcement with real local auth and database.
- No live production API interaction, real featured listing runtime verification, customer/provider activity or real partner publication performed.

## Acceptance matrix
| Requirement | Result | Evidence / remaining gate |
|---|---|---|
| Existing homepage and account/navigation architecture reused | PASS | Source audit, navigation validator, frontend regressions |
| Classic Teal light/dark and official logo | PARTIAL | Implemented; actual contrast/visual review blocked |
| Real catalogue selection, image integrity | PASS (unit/fixture) | Existing selection tests, real-only empty-state test; live inventory runtime remains unverified |
| Hero actions, controls and same-record listing | PASS (component) | Interaction tests; screenshot/geometry pending |
| Feathered transition, desktop/mobile layout | PARTIAL | CSS compiled; visual acceptance needs Chromium |
| Search, filtering, reset, body-type deduplication | PASS (component) | Existing real-query handlers; relocated body input tested |
| Four-column desktop, narrow-phone one/two cols and seller actions | PARTIAL | CSS and TS count contracts; actual viewport geometry pending |
| Blank partner strip, ordering/display logic | PASS (component) | No default partner records; visibility/order tests |
| Admin upload, add/edit, order, draft then publish | PASS (fixture) | React integration, HTTP tests |
| No unpublished entries or draft logos exposed | PASS (fixture) | Actual HTTP projection/access tests; real RLS unverified |
| Asset migration and real role permissions | BLOCKED | Static SQL preflight passed; local replay/role probes needed |
| Footer and global themes | PARTIAL | CMS destinations preserved; real visual review blocked |
| Frontend tests, typecheck, lint, build | PASS | Executed with available Node; repeat on declared runtime |
| Full backend regression | BLOCKED | Execution terminated, targeted regressions passed |
| Owner visual/release certification | BLOCKED | Browser, declared runtime, local DB, remaining validators, owner review |

## Files changed
See CHANGED-FILES.txt, generated byte-for-byte against prior consolidated source. No existing source file deleted. Existing tests were not removed or weakened: assertions changed only for explicit design requirements (legacy showcase no longer substitutes, category field moved, visible county, reset label, narrower phone threshold); now verify those behaviors. Added partner publication tests.

## Next steps
Follow START-HERE.md; apply migration only to isolated local database, use exact Node toolchain, retry browser verification and compare to DESIGN-REFERENCE.webp, resolve inherited validators and full backend regression, then request owner approval. No automatic release, push or merge.
