# KAYARD.KE — Classic Teal global design correction
**Date:** 28 December 2026 (Africa/Nairobi)  
**Scope:** Source-level presentation convergence and local browser/regression verification; not production certification.

## Baseline and safeguards
Recovered the latest available prior Auto Services redesign archive (KAYARD-AUTO-SERVICES-REDESIGN-20261227.zip) and preserved its 5,387 source entries. Prior reconciliation identified the matching code/assets from GitHub main at ca4e91751cc8d1b72ef51cfcd3b46e81f5019b04; the repository was not fetched or changed again for this final package. The original baseline is not replaced with a new architecture. The changed-file manifest records the baseline and final Git blob hashes for 31 frontend/validation files. No backend, database, migration, payment, authentication role or permissions files were changed. During local design verification no hosted database writes, commits, pushes, merges or deployments were performed. The user subsequently authorized publishing this design-only change to main; remaining corrective work is deferred to Claude Code. Real user records were not created or modified.

## Classic Teal palette
| Role | Value |
|---|---|
| Deep ocean teal | #073B46 |
| Accessible primary action | #087780 |
| Rich teal | #08636F |
| Bright turquoise accent | #17BEB8 |
| Soft aqua | #CFF5F4 |
| Light page | #EFF9F9 |
| Light card | #FFFFFF |
| Light main text | #102D3A |
| Dark page | #091F29 |
| Dark card | #14343E |
| Dark ink | #E9F8FA |
| Dark accent | #6DE4DE |

The supplied campaign reference is the layout/palette authority. Actual logo art and the real catalogue are the data authority. The brighter turquoise is paired with deep text; darker teal actions use white text. Existing domain-specific warning, error, success and informational states retain distinct meaning. Saved legacy default branding colours are normalized; genuine administrator customizations are not forcibly overwritten.

## Implementation
- One shared Classic Teal token layer used by public and role-specific workspaces; Tailwind aliases, global CSS and old brand defaults harmonized.
- Desktop hero reproduces the reference's crisp diagonal turquoise transition with an unmasked, unfiltered original listing photograph. Seller, vehicle, location, price and listing destination remain the existing application data. Portrait/unusual source photos are handled without stretching.
- Mobile hero uses a deliberate stacked composition, a sharp image and separate readable genuine listing caption, accessible carousel controls, and a two-column quick-action grid. The existing five-destination dock is retained instead of inventing new navigation.
- Category controls, filter panel, inventory view, partner strip, footer and existing responsive layout retained. No duplicate category sidebar; no fabricated listings, sellers, partners or images.
- Shared light/dark switch applied to the public navbar and admin, dealer and personal dashboards; the preference persists across reloads. Theme readiness applies throughout the application and respects the current account/routing architecture.
- Generated compatibility stylesheet bridges legacy utility colours to canonical tokens in both themes. It does not blanket recolour photos, arbitrary controls or domain status meanings.
- Admin command centre hero, notices, quick actions and status cards; dealer command centre and navigation; personal greeting; Auto Services and auction accents aligned.
- Legacy duplicate mobile dock style removed; the existing role-aware menu and participant escrow restrictions are preserved. The two stale navigation validator assertions now require the exact current role-aware condition in both desktop and mobile and verify saved vehicle destination authentication. Brand validator now checks the new palette in both modes and scans emitted CSS declarations (legacy compatibility selector names are not rendered colours). Historical migration and favicon checks remain intact.
- No existing test was removed or disabled. Five source/contrast contract tests added for shared tokens, contrast, route readiness and image presentation; both generated sheets must be deterministic.

## Browser verification
Local Chromium, isolated network replay only, using actual previously captured publicly published catalogue records and photos. All external writes blocked. Account dashboard pages use local role fixtures; their backend-dependent metric panels may truthfully display unavailable data. This does not certify hosted authentication, real staff/dealer permissions or backend data accuracy.
- Eight homepage previews: 1440 light/dark, 390 light/dark, 320, 768, 1024 and 1750 light.
- Forty-four route previews: Auctions, Auto Services, Escrow, Support, Financing, provider/inspection marketplace, sign-in, personal dashboard, dealer dashboard, admin command centre and admin listing management across 1440 and 390 widths in both themes.
- All 52 measured previews: no horizontal overflow or uncaught JavaScript page errors. Browser results record actual selected theme, route headings and geometry.
- Featured image has CSS filter and mask none; genuine listing next/previous changes the catalogue photo and listing title. The SUV category action is selected and changes the inventory from 12 records to 2 in the replay. No duplicate category control. Mobile filter panel opens. Theme switches to dark and stays dark after reload. Empty featured state screenshot captured.
- The 44 route views are representative visual smoke checks, not exhaustive end-to-end interaction, account permission, link or operational testing across every application page. Screenshots, raw verification logs and the full source archive are in the delivered Library ZIP (docs/classic-teal-global/evidence/); the Git change intentionally includes source, report and manifest only. The tiny final rating-star/two shadow colour changes follow the earlier route screenshots; main homepage screenshots are unaffected. The project screenshot is not the staged reference: the real initial featured vehicle was a Volkswagen Golf and the actual seller photo replaces the mockup Prado/Nairobi scene.

## Verification results
Final exact Node.js 22.22.2 run: **PASS** — 284 test files passed; 2,491 tests passed, one existing skipped (2,492 total; 98.21 seconds). All nine commands exited 0 on the final source:
- Typecheck, lint and production build.
- Mobile navigation polish: 38/38.
- UI surface convergence, frontend runtime contracts, unverified public claims, brand identity and brand palette convergence.
- Build has a non-blocking chunk-size warning. No backend test suite was run because all backend files remain byte-for-byte unchanged.

## Outstanding / release gate
1. No claim of a pixel-identical screenshot or universal live workflow certification: the actual catalogue differs and the caption is separated for phone readability.
2. A global theme layer and representative routes were verified locally, not the appearance of every platform route or third-party widget.
3. All real API authentication, RLS, transactional workflows, live payments, production hosting and CI release certification remain outside this design-only change and retain their existing status.
4. Repository main may have advanced since the recovered baseline. Claude Code should reconcile this manifest against current main, review source diffs, run CI, then follow the separate approved master correction/production directive. Never wholesale overwrite newer unrelated changes.
5. Authorization covers the design-only Git commit, push and merge to main. No hosted Supabase or separate deployment operation is authorized. Automatic deployment hooks may run according to existing repository configuration.

## Reproduction
From the extracted KAYARD root, install the declared locked dependencies with the declared Node 22.22.2 runtime and run npm run typecheck, npm run lint, npm test, npm run build, npm run validate:mobile-navigation-polish, npm run validate:ui-surface-convergence, npm run validate:frontend-runtime-contracts, npm run validate:unverified-public-claims, npm run validate:brand-identity, and npm run validate:brand-palette-convergence. Use a local/test environment; do not target hosted production for writes. The archive omits node_modules, build output, local secrets, raw role fixtures and Git history.
