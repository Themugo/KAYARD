# KAYARD.KE Auto Services — Screenshot 1 redesign and integration handoff
Date: 27 December 2026 (Africa/Nairobi)
Baseline: verified prior main checkpoint `7684892da06a52322f40820b877a4c51247d096e`, tree `ed4903e9f5b760af847240a719bb8dad776a0454`. The local source snapshot was used as the donor. Reconcile against the current remote before applying any changes; do not assume the remote has not advanced.

## Verdict
**Design and public entry-point integration: implemented and locally verified. Full Auto Services end-to-end certification: PARTIAL / NOT CERTIFIED.** The design is an implementation of Screenshot 1 within the existing application, not a new website. The reference's partner logos, guarantee-like copy and sample businesses are deliberately absent. Inherited AS-06 integrity gate blocks new inspection booking submission; there is no attempt to bypass it. No production deployment, hosted database mutation/migration, commit, push or merge was made in this assignment.

## Baseline audit and feature map
See BASELINE-AUDIT.md for the audit undertaken before the redesign. CHANGED-FILES.json lists added/modified files relative to the local starting snapshot with SHA-256 hashes; it is the safe review/apply inventory for Claude Code. The reference and live-page screenshots define the design target, not new business data.

| Existing feature | Updated implementation |
|---|---|
| Old three-card landing, car hero, separate journey and management tiles | Replaced by a single mechanic-led hero with feathered teal treatment; two compact service panels, four service choices, partner strip, five connected steps and three management/support panels. |
| Existing navigation and mobile dock | Same shared logo, auth, account controls, sell control, navigation and footer. On this page only use the existing compact real-notices rendering (no generic fallback ticker), compact header/footer spacing and existing dark-ready gate. Published notices still render. |
| Match inspection and choose provider | Both lead to the single canonical provider directory. Match starts with pre-purchase and verified-service filters and opens location/vehicle refinements. Browse starts with pre-purchase filter. No automatic assignment is claimed. Legacy vehicle-linked staff coordination remains available via its existing listing CTA/deep link. |
| Garage and roadside | Garage begins with workshop filter. Roadside begins with recovery and travels-to-vehicle intent. Existing taxonomy, county/town/geolocation (coarse and consent-based), search, public profile and request/contact workflows are preserved. No fake fleet, dispatch, travel times, rates or payments. |
| Customer workspace | Existing Personal Buying workspace continues to render owner-specific inspection records, payment/report states and now also reuses MyServiceRequests for garage/roadside requests. Public landing no longer fetches private inspection records. |
| Applications and provider operations | Existing application modal, login/register return destination, capability declaration and approval architecture remain. Signed-in accounts have a Manage your business action opening the existing ProviderServicesModal; that modal and organization/garage/professional workspaces retain their authorization boundaries. |
| Provider profile | Validated public UUID in URL; fetch from existing public profile API; response identity and required structural validation, retry/back on error. Guests accessing booking/service request/affiliation are directed to existing login with profile return URL. Optional public contact is displayed and valid phone receives a tel action. Only requestable verified categories expose service request entry. |
| Public content and partners | Extends existing content documents, draft/revision/publish API and secure logo assets. Existing editor now offers Auto Services predefined image selection, crop position, headline, intro, panel copy, card images/text, five journey labels and partner/journey visibility. Partner editor supports active, featured, alt, description along with existing name, upload, website, ordering, publication, removal. No duplicate CMS or database. |
| Brand and themes | Classic Teal tokens, shared font, original brand logo. Real project card images and a new illustrative mechanic hero created to match user-owned reference, not a named provider. Dark ready only for the audited landing route, not newly certifying sub-workspace themes. |

## Route and action inventory
| Action | Authoritative destination or existing operation | Test |
|---|---|---|
| Auto Services logo/navigation | `/?nav=inspections` | Browser direct route and active navigation |
| Match Me / Find a Provider | `/?nav=inspection-marketplace&service=match` | Browser click, refresh, back/forward; unit search filter |
| Choose an Inspection Business / Browse Providers | `/?nav=inspection-marketplace&service=inspection` | Browser click, refresh, back/forward; unit filter |
| Find a Garage | `/?nav=inspection-marketplace&service=garage` | Browser click, refresh, back/forward; unit workshop filter |
| Find Help Near Me | `/?nav=inspection-marketplace&service=roadside` | Browser click, refresh, back/forward; unit recovery filter |
| Provider profile | Same finder route + `providerRef=<public UUID>`; existing GET /api/inspection/providers/:id | Direct retrieval, mismatched identity/error/back and missing contact tests; actual live provider not submitted |
| Directory | GET /api/inspection/providers, GET /api/inspection/service-taxonomy; existing make API | Existing backend/FE tests; browser isolated empty state uses canonical taxonomy |
| Legacy coordination | `/?nav=inspections&action=request` and catalogue CTA | Existing account/modal test preserved; guest login return |
| New provider inspection booking | Existing BookingFlow, POST /api/inspection/bookings + selection/slots APIs | Existing validator and regression tests; final submit still explicitly blocked by AS-06 |
| Booking confirmation | `/?nav=inspection-marketplace&bookingRef=...`; owner-authorized GET booking | Existing behavior retained; no genuine new booking confirmation generated in this run |
| Report | Existing owner-only report APIs and report component | Existing report access tests; PDF validator inherited failure |
| My Auto Services | `/?nav=dashboard&section=buying`; guest login next preserves route | Browser guest login, customer tracker component and owner masking tests |
| Garage/roadside request | Existing RequestServiceForm and garage API; MyServiceRequests history | Existing backend fixture tests, reused UI; authenticated live submission not performed |
| Apply Now | Existing ProviderApplicationModal / `/?nav=inspections&action=apply-provider` login return | Browser modal and sign-in next; existing registration/CMS and provider regression suites |
| Manage your business | Existing ProviderServicesModal / `/?nav=inspections&action=manage-business` | Existing modal/access code; signed-in workspace live E2E not verified |
| Contact Us | `/?nav=support` | Browser navigation |
| View All Partners | Real published partner-directory modal, only shown with approved entries | Component tests with explicitly isolated fixtures; empty production-neutral state in screenshots |
| Partner/CMS admin | Existing Public Platform Management, `/api/public-content/admin/partners`, `/api/public-content/admin/auto_services` | Four HTTP tests against isolated DB/auth simulator plus PG17 role rehearsal |
| Footer, generic navbar, account login, mobile dock | Existing shared KAYARD application | Layout rendered, main navigation and login destinations verified; complete global menu/real role E2E not claimed |

## Backend/database and authorization
- New migration `20261227231000_auto_services_public_content.sql` extends the existing public_content_documents kind check, inserts one unpublished document row and leaves existing ACLs/RLS/revision trigger intact. No new table or storage system. Existing partner metadata is optional JSON. Old records remain compatible.
- Existing routes protect admin actions with protect/adminOnly/requirePermission; public GET serves only published state, partner projection filters inactive/unpublished entries and omits admin timestamps. Auto Services publish requires exact saved revision; invalid image paths/unknown keys/markup rejected. Logo uploads still use existing checked asset store and private draft access. Existing public logo visibility guard remains authoritative.
- Isolated PostgreSQL 17.5 (PGlite) rehearsal applied exact prerequisite public-content, partner and new migration. Preserved pre-existing data and no auto-publication; anon/authenticated SELECT and UPDATE denied, service_role can save and append history, immutable revision guard rejects modification, unknown kind rejected. This is an actual local PostgreSQL-engine rehearsal of this migration subset, not a full hosted Supabase stack/RLS certification.
- Migration is NOT applied to the user's hosted database. Before rollout use authorized local/staging migration chain and existing backup strategy. Roll back application first if required, preserving data/revision history; do not delete published content or revisions to shrink check constraints. Older code ignores the extra kind; a narrow constraint rollback is only safe after a separately approved archival process. 
- No booking/payment/schema/security bypass, fabricated provider/partner, simulated success or unapproved commercial changes. Source still uses two pre-existing booking lanes; did not create another system.
- Existing notifications, support cases and payment/report operations remain intact; actual delivery, hosted RLS, payment processor and provider/customer/admin live operations require controlled integration certification.

## Actual verification results: Node 22.22.2
| Check | Result |
|---|---|
| Full frontend Vitest | **PASS — 283 files, 2,486 passed, 1 skipped, 0 failed (2,487 total)** |
| Focused Auto Services/theme/CMS frontend | **PASS — 19 files, 146 tests** |
| Typecheck and lint | **PASS** (project lint is tsc --noEmit) |
| Production Vite build | **PASS**; existing large bundle/chunk warning remains |
| CMS route tests | **PASS — 4/4**, isolated DB/auth fixture, not production |
| Backend inspection/provider/CMS/hardening targeted Jest | **19 suites passed, 2 failed; 280 passed, 1 failed**. R17 capacity/slots assertion and AS-02 test runner import conflict both reproduced unchanged on baseline. AS-02 actual Vitest test independently run using explicit include: **10/10 passed**. No assertion weakened. |
| Source validators | **8/9 pass**: Auto Services mobile, business hardening, public ownership boundary, inspection marketplace (37/37), Supabase migration naming/ordering, CMS schema, unverified public claims and public journeys. **Inspection QA report PDF generation validator fails** identically on baseline; not waived. |
| Local PostgreSQL 17.5 migration rehearsal | **PASS** for scope above |
| Real Chrome local preview, isolated read-only public snapshot replay | **PASS**, 1440, 1536, 1920, 768, 360, 390, 430 px widths; both light and dark at 1536 and 390. Every card image decoded, four cards and five steps, no horizontal overflow, no page-level JS errors. Direct paths, refresh/back/forward and seven public entry actions tested at desktop. Dark-ready is set and card computed colors changed (#FFF / #12343B light; #183733 / #E9F8F4 dark). |
| Local authenticated full-stack E2E with real account, payment, provider, availability, report and notifications | **NOT VERIFIED**; no hosted accounts or writes used. |

The browser verification used the compiled actual application and a read-only isolated public API replay (no writes and no fabricated providers/partners). No publish state was available for Auto Services/partners in that isolated replay, so screenshots show safe built-in content and an honest empty partner strip. The browser's actual screenshots are in evidence/. The fixture-backed API tests are labeled in their sources. No test was removed to achieve a passing suite; assertions expecting the obsolete layout were updated to check the new layout and actual actions. Existing backend failures were not hidden or silently patched.

## Acceptance matrix and blockers
| Area | Status | Outstanding |
|---|---|---|
| Approved design, compact visual hierarchy and shared shell | PASS (local visual comparison) | Exact pixels differ because shared typography/logo/footer, project card photography and responsible claims retained; empty partner rail not filled with invented brands. |
| Desktop/tablet/mobile light, desktop/mobile dark | PASS | Manual screen-reader/real-device/browser matrix beyond local Chromium not verified. |
| Service discovery, category filtering, location refinement and public profile | PASS (browser/behavioral tests) | Hosted live-provider dataset and authentication E2E not verified. |
| Trust and provider independence | PASS | No nationwide coverage, rating, dispatch or guarantee invention. |
| Admin partner/content editing and publication | PASS (schema/component/isolated routes and PG17) | Requires owner-approved migration, staged role/runtime certification and genuine partner asset publication. Hero/card images selected from approved bundled assets; arbitrary admin image upload, unrestricted section order, custom trust claims and arbitrary CTAs deliberately not offered. |
| Customer records access | PASS (existing owner-masking/component tests, guest return) | Authenticated live account with both inspection and garage/roadside records not verified. |
| Provider applications and operational workspaces | PARTIAL | Existing workflows connected; actual account verification, staff assignment and hosted evidence uploads not executed. |
| Garage and roadside request lifecycle | PARTIAL | Search and profile/contact entry connected, existing APIs and tracking reused; full live request/reply/estimate/close notifications not verified. |
| Inspection vehicle/location/schedule/provider stages AS-02–05 | PARTIAL | Existing partial stages and validators preserved; live scheduling/coverage/overlap/concurrency certification remains outstanding. |
| AS-06 final booking submission | **FAIL / P0 BLOCKER** | BookingFlow intentionally refuses a new booking until coverage, appointment overlap and safe retry/idempotency are certified. Do not remove this guard without completing actual backend integrity work. |
| AS-07 booking confirmation | PARTIAL | Existing reference-driven route retained; depends on reliable AS-06 completion. |
| AS-08 report | PARTIAL / P1 | Existing owner-authorized report UI and access checks retained. Inherited PDF QA validator failure remains. Full report/revision/evidence E2E not certified. |
| Production readiness | NOT CERTIFIED | Backend inherited test failure, QA/PDF, hosted/staging integration, CMS migration approval, real data and notification delivery remain. |

## Next steps for Claude Code
1. Read BASELINE-AUDIT.md and CHANGED-FILES.json. Check current repository branch/HEAD and compare hashes before applying this checkpoint. Keep any later commits; do not overwrite the main branch with the entire ZIP.
2. Review the UI against reference and confirm the safe wording/empty partners. Authenticate in isolated test environment to exercise customer, provider, admin and partner publication actions. Run the new migration against local/staging PostgreSQL 17 with authorized test data.
3. Continue the saved AS-01–AS-24 master directive: prioritize AS-04 duration/overlap/concurrency, AS-05 exact service-area eligibility, AS-06 owned draft and idempotent transactional submission. Eliminate the inherited R17 test failure on its actual business contract; resolve Jest/Vitest inclusion rather than deleting tests. Re-enable booking creation only after real integration coverage and concurrency protection.
4. Certify AS-07 actual reference, notification deduplication, AS-08 report ownership/evidence/PDF/immutable revisions. Complete remaining service operation lifecycle certification. Keep real booking/payment/notification results truthful.
5. Run comprehensive backend regression, PG17 integration, RLS and role-by-role browser certification; compare live design only after explicit approval. Do not deploy, push, merge or modify production database without separate authorization.

