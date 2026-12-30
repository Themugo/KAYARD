# Stages 3–7 audit — 2026-12-30

Legend: **Done** = executed and evidenced; **Partial**; **Blocked**; **Untested** (no browser/device/hosted access here).

## Stage 3 — Partners / public content — *Blocked on hosted migration; code not re-tested end-to-end*
- Findings: `/api/public-content/partners` returns 404 `CONTENT_KIND_UNKNOWN` because hosted lacks `public_content_documents`; migrations `20261227160000_homepage_partners.sql` and `20261227231000_auto_services_public_content.sql` are unapplied hosted (HOSTED-READONLY-AUDIT).
- Existing: `PartnersStrip` and `partners.test.tsx`; empty-state rendering covered by tests (placeholder-logo absence not re-verified).
- Overlap: homepage config is split across `platform_config`, `hero_slides` and `public_content_documents` (three stores).
- Order: apply `public_content_documents` before `homepage_partners`; verify RLS/grants in the migration before approval.
- Risk: partners admin cannot save until applied.

## Stage 4 — Catalogue integrity — *Partial (counts only)*
- Hosted: 15 cars (12 available, 3 soft-deleted), 3 featured campaigns, 4 dealers, 9 users. Image/duplicate-photo checks and sitemap not run.
- Code: public listing visibility (`isPublicListing`) excludes soft-deleted; featured feed uses available listings only, hero de-duplicated by id (verified in code).
- Duplicate sources of truth: `VehicleCard.tsx` (Gallery/Dashboard/DealerProfile) vs inline marketplace cards with `InventoryCardMedia`.
- Proposals only (no data changes): review the duplicate Golf photo and the third campaign with the owner.

## Stage 5 — DB / security reconciliation — *Partial*
- Hosted behind repo by 155 migrations; 45 hosted-only history entries; two naming stamps for foundational migrations. See HOSTED-READONLY-AUDIT.
- Not done: RLS/grant diff, backup + isolated restore plan test, env isolation test. All need hosted access or credentials.
- Recommendation: restore a backup into a scratch project, replay the repo migrations there in order, diff schemas, and only then plan per-migration approval for production.
- Local DB journeys were not re-run on the new main this round (**Untested**).

## Stage 6 — Regression / responsive — *Partial*
- Done: tsc clean; vitest on hero/home/components passes (38 tests in the directly affected suites); earlier full runs on main-based branches: frontend 284 files / 2529 passed, backend about 5,167 passed (not repeated on the final tree).
- Validators: see VALIDATOR-TRIAGE (43 still failing, unclassified).
- **Untested:** all browser, device and screenshot evidence (no browser in this environment).

## Stage 7 — People & Businesses — *Done as audit only*; see PEOPLE-BUSINESSES-AUDIT-20261230.md.
