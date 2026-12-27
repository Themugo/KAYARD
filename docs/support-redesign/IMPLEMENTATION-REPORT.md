# KAYARD.KE — Support Resolution Centre redesign and audit
**Date:** 27 December 2026 (Africa/Nairobi)
**Source:** KAYARD-KE-CONSOLIDATED-20261227-UNCERTIFIED.zip
**Input SHA-256:** 67490c7d3f565a77c845031e66788391a1a4e67eab1ced544b66650a96c40066

## 1. Scope and visual acceptance

Rebuilt the existing canonical Support route from the supplied reference rather
than layering another page over the old implementation. The desktop layout uses
a compact full-width hero with an illustrative Kenyan automotive call-centre
photo; one search bar; seven primary topic cards; one FAQ preview (six groups,
two questions each); one resolution desk; and the existing global header and
footer. The same canonical actions are intentionally linked in the hero and
desk as in the reference. No extra promotional/process strip, duplicated
FAQ search, guest case form, breadcrumb/journey label, or cloned ticker is
rendered on this page. Genuine platform notices remain visible once each when
applicable. Other routes retain their existing shell behaviour.

The photo is an illustrative asset, not evidence of a real employee. FAQ titles,
counts, live notices, published CMS content and application navigation are not
copied from the mockup as real data. The fallback FAQ catalogue has 19 questions
(including two supplemental topics); the public compact preview presents 12
questions and the full catalogue is accessible via search and View all.
Automotive services, technical and general help remain available in the
dropdown, full FAQ and case form. Screenshot evidence depicts isolated test
fixtures, not actual users or production data.

## 2. Function and authority

| Journey | Implementation and scope |
| --- | --- |
| Public help discovery | Canonical /support alias and /?nav=support; category cards, synchronized search/filter, real CMS/fallback FAQ, accurate counts, accordion, related navigation and case action. |
| Sign-in and customer workspace | Existing account and auth architecture; guest CTA restores intended create/track action and topic after authentication. No guest form/private data; sensitive drafts not saved to browser storage. |
| Raise a case | Actual support config; category, optional supported transaction ID, subject and issue; explicit review/edit; API validation; same idempotency key for retries of an uncertain request; confirmation only from actual case response. |
| Track and communicate | Owned case list with pagination, status filter, real case number, detail, conversation, eligible reopen and rating; loading/empty/error/retry states. Case list filters are page-local and labeled. |
| Staff workflow | Existing staff queue, metrics and team; filtering, assignment, replies/internal notes, escalation, resolution and valid transitions; read-only oversight where authorized, reason recorded for oversight; no rights by frontend role alone. |
| Notifications | Existing server event/notification paths retained. External email/SMS delivery not certified; no new providers or promises. |
| Attachments and references | Text-only case workflow; no secure attachment or record-picker API exists in inspected support domain. Optional typed supported record identifier is linked only when server validation authorizes it. No unsupported attachment button. |

## 3. Architecture, access and database

- Reused the existing /api/support namespace, tables, case numbers, message
  thread and staff permissions. No new accounts, tables or payment paths.
- Added account-generation and request identity checks to prevent stale client
  responses from exposing another account/case; backend ownership still
  authoritative. Removed real-looking invented references on unlinked cases.
- Preserved internal-note privacy and restricted oversight; validated customer
  authentication, unrelated staff access, case assignment, reopen/rating,
  optimistic row version and status transitions against actual local HTTP APIs.
- One forward migration: `20261227103000_support_assignment_atomic_guard.sql`.
  It replaces the existing canonical append/update RPC bodies using
  CREATE OR REPLACE, checks assignment within the existing FOR UPDATE row lock,
  retains signatures and privileges (service_role only), leaves all tables
  and existing RLS policies intact, and permits pure authorized reassignment.
  Applied successfully in the disposable local migration rehearsal, not to a
  hosted database. Release requires reviewing and applying through the existing
  migration process; rollback must restore the prior RPC bodies with original
  grants, not remove the functions or data.
- The rest of the uploaded project, including Auto Services work, retains its
  original content. See changed-files manifest. Support-only app-shell changes
  and regenerated theme rules affect the canonical Support surface.

## 4. Visual and runtime checks

Actual compiled Vite preview exercised in Chromium, isolated from production
with deterministic API fixtures; external endpoints blocked. Tested public
light theme at 1536, 1280, 768, 390 and 320px, public dark at 1536 and 390px,
customer review/create/list/detail/reply at desktop light/mobile dark, agent
queue/assignment/reply/status at desktop light/mobile dark, and read-only admin
oversight at desktop. All 12 scenarios passed: duplicate selectors absent,
realistic layout and no horizontal document overflow, canonical interactions,
no unexpected browser errors. Expected guest auth probes return 401. Fonts and
production external hosts were blocked; images locally served.

The separate isolated local backend journey ran PostgreSQL 17.12, PostgREST
12.2.3, Redis 8.0.2 and Node 22.22.2. All 280 migrations applied and 28/28 HTTP/
database assertions passed (21 support, 7 adjacent moderation), including
idempotency, ownership, privacy, assignment guards, status/reopen/rating,
escalation and audit. Browser calls used fixtures; the DB journey separately
tested real application operations with disposable synthetic accounts.

## 5. Automated checks

| Check | Actual result |
| --- | --- |
| Focused frontend support/theme | 54 passed / 5 files |
| Full frontend regression | 279/279 files; 2,471 passed, 1 skipped, 0 failed |
| Backend support Jest | 2 suites; 72/72 passed |
| Typecheck | Passed (exit 0) |
| Lint (project-defined TypeScript check) | Passed (exit 0) |
| Production build | Passed (standard existing bundle-size warning; no build error) |
| Support-specific structural validators | Admin desk 26/26, case domain 20/20, communications lifecycle 11/11, public surface 21/21, user surface PASS |
| Navigation convergence validator | 43/43 passed |
| Browser scenarios | 12/12 passed in fixture-isolated real Chromium |
| Real local DB rehearsal | 280/280 migrations, 28/28 journey checks |

**Verdict: support design and tested local journeys passed.** Production release
remains uncertified. Full backend suite outside the support-specific tests and
full multi-module DB/browser certification were not run in this scoped task.
No existing test was deleted or weakened. The single skipped frontend test is
reported as skipped, not passed.

## 6. Remaining limitations and release handoff

- This is support-specific local design and behavioural verification, not a
  production-wide certification. The baseline is explicitly UNCERTIFIED; all
  unrelated workstreams remain in their supplied state.
- Real hosted authentication, deployed API/notification delivery, live CMS
  contents, production data consistency and deployment have not been exercised.
- No attachment feature or external notification service was invented.
- Exact source reference layout is preserved, adapted to existing shell,
  typography, data and responsive requirements. Real CMS FAQ totals may differ
  from the mockup counts; the default screenshot derives from fallback data.
- Review the changed-files manifest and run the repository's full certification
  and production release gates when authorized. No GitHub, hosted database,
  payment, programme activation or deployment operation was performed.

## 7. Reproduce locally

Use Node 22.22.2, install each lockfile's dependencies using npm ci in project
root and backend. Run npm run lint, npm run typecheck, npm test and npm run
build; execute backend Jest for tests/support. See evidence directory for
commands/results, docs/support-redesign/browser-audit.py for fixture browser
checks, and ci/db-journeys/run.sh with ONLY_JOURNEYS=28_support_and_moderation
against a disposable local database. Do not point rehearsal at hosted systems.

## 8. GitHub reconciliation

The GitHub commit carries support-specific source, tests, migration and documentation only. The complete evidence directory and supplied design reference are retained in the user’s separately delivered archive, not added to the public repository. Local full-suite results above refer to the uploaded consolidated baseline. The source differences between that archive and GitHub main outside Support (auction, inspection and other files) are intentionally not applied by this change. The updated Support test and generated theme are reconciled against main.
