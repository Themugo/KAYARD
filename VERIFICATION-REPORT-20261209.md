# Verification report 2026-12-09
Changed (tests only, no component/permission/backend change):
- src/__tests__/pages/dealer/StaffEmployment.test.tsx
- src/__tests__/pages/dealer/DealerTeamRolesPanel.test.tsx
- src/__tests__/pages/dealer/DealerWorkflowWrites.test.tsx
Results: tsc 0 errors; vitest 255/255 files, 2258 passed, 1 skipped; vite build OK;
validators hero-admin-control, vehicle-presentation-compliance, homepage-compact-layout, stage35-home-hero-pair,
homepage-convergence, hero-mobile-assets, supabase-migrations, migration-hygiene, code-splitting all exit 0;
backend jest (dealer employment/team/invitation/isolation suites): 11 suites, 391 tests passed.
Not run: full backend suite (killed by sandbox), browser/e2e, live DB migrations, Git merge (no .git in archive).

## 2026-12-10 addition: hero photo fit and edge feather
Changed: src/components/home/PremiumHero.tsx (sets --kk-photo-fit on the photo wrapper at image load),
src/components/home/premium-hero-showcase.css (wrapper takes the photo's own ratio inside the unchanged stage; perimeter-only mask feather).
Re-verified: tsc OK, vitest 255/255 files (2258 passed, 1 skipped), build OK, 4 hero validators exit 0.

## 2026-12-10 audit: registration, dealer approval, listing, featuring
- Backend suites (registration, dealer application/approval, personal+dealer listings, featured campaigns, auth): 28 suites, 504 tests passed.
- Frontend/backend contract validators (9) exit 0. All 250 migrations replay cleanly on a fresh Postgres 16.
- Local DB checks: featured campaigns accept valid periods, reject overlaps and end<start, allow paused overlaps; dealer approval RPC approves/rejects,
  refuses undecided drafts (APPLICATION_NOT_SUBMITTED) and refuses non-admins.
- Fixed: removed unused submitVerification client helper (pointed at a route that does not exist).
- Added: runbooks/FEATURED_CAMPAIGNS_{1_PREFLIGHT_READONLY,2_APPLY_NEEDS_AUTHORIZATION,3_POSTVERIFY_READONLY}.sql (tested on a hosted-like DB, idempotent).
- NOT applied to hosted. Hosted still needs the two featuring migrations (owner authorisation).
- Not run: live API journeys (PostgREST unavailable in the sandbox), browser tests, email delivery.

## 2026-12-10 (later): first-dealer readiness
- runbooks/FIRST_DEALER_READINESS_READONLY.sql: 39/39 rows true on a fully migrated local DB; negative test flags exactly the broken items.
- ONBOARDING_V2_3 postverify 35/35; ONBOARDING_V3_3 postverify 39/40 locally (the user_auth grant row reflects Supabase default grants in the local bootstrap; RLS blocks rows; judge on hosted).
- Hosted database NOT inspected or changed. Readiness on hosted is confirmed only when the script is run there.

## Listing completion and dashboard navigation fixes (2026-12-10)
- Listing create/add-photos now allow 180 s for multipart upload (was the shared 30 s client default); timeouts and dropped connections show a plain retry message (retry is idempotent); 404 and network kinds are no longer all reported as "server".
- Unapproved dealers' button reads "Save private draft" instead of "Publish vehicle".
- Dealer: Back to overview and Sign out are visible in every section header (all screen sizes); Cancel added to Banking, Collection account, Vehicle requests, Profile and Notifications settings.
- Personal: banner shows Back to overview (sections) and Sign out (with confirmation).
- Checks run: tsc 0 errors; full vitest before the final test edit 2256/2258 (2 sidebar queries made ambiguous by the new header Sign out, adapted to the sidebar title); dealer/components/navigation suites 752/752 after; build OK; hero/contract validators exit 0.
- Not run: live API/browser journeys, hosted DB. Likely remaining cause of a listing failure on Render: missing or invalid CLOUDINARY_* env (returns 500 "Cloud storage not configured").
