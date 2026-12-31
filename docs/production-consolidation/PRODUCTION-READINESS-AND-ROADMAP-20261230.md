# KAYARD production-readiness report and roadmap — 2026-12-30

**Verdict: not ready to certify.** The code on main is largely healthy, but the hosted database is far behind the repo, 43 validators are unclassified, and no browser/device evidence exists.

## Status by area

| Area | Status | Evidence |
|---|---|---|
| Frontend build/type | **Done** | tsc clean; vite build OK (earlier tree); targeted vitest passes |
| Backend tests | **Done on earlier tree**, not repeated on final | ~5,167 passed |
| Hero / featured vehicles (code) | **Done** | campaign-first, de-duplicated, available-only (verified in code) |
| Hero photo-fit work from the zip | **Partial** | integrated on this branch, unit tests pass; visual result **untested** |
| Hosted DB parity | **Blocked** | 155 repo migrations not applied; `hero_slides`, `public_content_documents` absent; approval required |
| `/api/hero` 500, partners 404 | **Blocked** (root cause known) | needs approved migrations |
| Validators | **Partial** | ~30 fixed with proof; final tree: tsc clean, build OK, vitest 286 files / 2553 passed, release + marketplace-release-gate pass; 43 open and unclassified |
| People & Businesses | **Audit done**, implementation not started | PEOPLE-BUSINESSES-AUDIT |
| PWA / emblem | **Icons, manifest, favicons and install prompt wired** (unit-tested); SW registration blocked; device install **untested** | PWA-BRAND-BASELINE-AUDIT |
| Browser / device / responsive | **Untested** | no browser available here |
| GitHub Actions status | **Unknown** | not reachable from here |
| DB journeys on new main | **Untested this round** | |
| Backup/restore, RLS diff, env isolation | **Not done** | need hosted access |

## Prioritised roadmap
1. **Merge and CI**: push this branch, get CI green, squash-merge (approval).
2. **Hosted schema** (highest user impact): restore a backup into a scratch project, replay migrations, diff; then per-migration approval for the hero, partners and public-content set. This fixes the homepage hero API and partners.
3. **Finish validator triage** (43), starting with security-flavoured rows (auction lifecycle, admin reviews, lead CRM, control-room env contract).
4. **Real-device pass**: homepage at 360/375/390/430/desktop, hero photo fit, shortcuts, bottom nav.
5. **People & Businesses** steps 1–2 (shared eligibility function; mandatory reasons) then duplicate report.
6. **Brand/PWA**: approve emblem and palette, then wire assets and fix the install prompt; SW registration only after device tests.
7. **Catalogue**: owner review of duplicate photo and the third campaign (no automatic changes).

## Outstanding risks
Hosted drift; unknown CI state; unverified mobile rendering; deletion/duplicate policy gaps; 43 unclassified validators; inspection PDF is not stored as an uploaded artifact (validator kept strict, awaiting product decision).
