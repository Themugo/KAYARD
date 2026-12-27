# KAYARD AUTO SERVICES — MASTER PLATFORM CONSOLIDATION
## AS-01–AS-24 | Complete Product Implementation | Premium Design | Full-Stack Integration | Provider White-Label | Production Readiness

# 0. AUTHORITATIVE HANDOFF AND EXECUTION CONTRACT

This document supersedes the previous AS-01–AS-08 consolidation and handoff prompts, while retaining all AS-01–AS-24 requirements below. Treat the mandatory corrective gates in this section as binding, not optional suggestions. Execute locally; do not push, merge, deploy or mutate hosted databases. A separate explicit authorization is required for release.

## 0.1 Establish and preserve the baseline

Start with `KAYARD-AS-01-08-CLAUDE-CODE-HANDOFF.zip`, or the latest user-authorized successor. Read `docs/as-consolidation/START-HERE.md`, the prior master consolidation document, all `docs/as-*/IMPLEMENTATION.md` reports, repository instructions, package manifests, lockfiles and migrations. Earlier reports are leads, not proof. Record archive SHA-256, repository HEAD, branch, dirty state and exact upstream main SHA if accessible. Preserve the archive and uncommitted work. Compare archive changes against upstream main using a three-way reconciliation where ancestry is available; otherwise use a documented file-level diff. Do not blindly overwrite newer main, reset, force-push or discard user changes. Work on a separate local branch or worktree. Record conflicts and their resolutions. If upstream is inaccessible, preserve the baseline and mark reconciliation blocked. Do not import unrelated changes from other projects.

## 0.2 Restore reproducible development and protect data

Read actual engine requirements (previous checkpoint required Node 22.22.2 or newer within 22), package manager and lockfiles. Install frontend/backend dependencies reproducibly using the declared package manager and frozen lockfiles. Do not silently upgrade dependencies or relax engines. Establish isolated PostgreSQL/PostgREST or the project's supported Supabase test stack, private test storage, test auth identities and configured test notification/payment adapters. Explicitly validate that URLs and credentials cannot target production; never copy live secrets into fixtures, logs or deliverables. Use synthetic data only in test environments. Preserve PostgreSQL/Supabase as canonical storage. Rehearse migrations on clean and representative populated isolated databases; verify constraints, backfills, RLS, grants, indexes, rollback/forward recovery and backup/restore procedure. Do not automatically apply hosted migrations. Record baseline commands, exit codes, counts and failures before changes.

## 0.3 Mandatory inherited defect closure (P0 before dependent workflows)

Create a traceability register linking every outstanding AS02, AS04, AS05, AS06, AS07 and AS08 defect ID in the prior reports to source files, correction, tests and evidence. Include AS-01 and AS-03 independent certification, legacy listing-inspection paths and any newer upstream corrections. No defect may disappear because the scope expanded. Close the following gates before declaring the inspection journey ready:

**Vehicle/location/drafts:** Reuse the existing catalogue and manual-entry fallback; validate normalized make/model/year/registration on server and client, test other package and legacy clients for schema compatibility. Validate address and optional coordinates as a pair, bounds and supported service areas. Persist a customer-owned draft using existing storage where possible, or a minimal necessary migration. Enforce ownership, expiry, version/concurrent update handling, account-switch isolation and refresh recovery. Do not store private address or credentials in URLs or insecure browser storage. Preserve valid selections and invalidate dependent fields when changed. Reconcile listing-based and provider-specific booking paths without breaking existing customers.

**Scheduling:** Resolve provider-first versus vehicle-first dependency without inventing availability. Use one server-side scheduling policy for availability and final booking, Africa/Nairobi dates, working hours, lead time, booking horizon, closures, package duration, provider/staff capacity and assignment restrictions. Model half-open intervals so adjacent appointments are permitted and overlapping appointments are rejected according to real capacity. Enforce the invariant transactionally at the database boundary (e.g. appropriate locking/exclusion constraints or existing transactional RPC); a read-then-insert check or unique start-time index alone is insufficient. Ensure every write path follows the same rule. Define hold expiry/release only if holds are supported or necessary; otherwise clearly state availability is not reserved until commit. Test parallel requests, cancellation/release, status changes, midnight, differing durations and staff capacity. Reduce per-day calendar request fan-out using existing efficient contracts or a minimal compatible range operation. Reconcile the inherited date-generation validator with Kenya-time behavioural evidence; do not simply delete its assertion.

**Provider selection:** Validate active/verified status, capability, approved service area at the actual location, package ownership and availability, operating model, branch and staff eligibility from authoritative records. County matching is only discovery filtering. If exact coverage cannot be established, fail closed rather than infer coverage. Revalidate after provider/package switches and inside final submission; invalidate incompatible appointments, packages and prices. Support actual profiles, pagination, reviews, credentials and honest empty states. Test status/coverage changes between selection and commit.

**Submission and payment:** Preserve `POST /api/inspection/bookings` and the existing payment architecture. Derive customer from auth and price from current database package, distinguish missing from zero, and require explicit reconfirmation when price/terms change. Use customer-scoped idempotency keys with request fingerprints and atomic uniqueness; repeated identical requests return the same authorized booking, conflicting payloads are rejected. Make booking, initial status history and necessary transactional records consistent. Use existing outbox or a minimal durable event mechanism where necessary; external delivery must not undo a committed booking. Recover after lost responses without duplicate bookings or charges. Test direct API bypass, concurrent retries, foreign drafts, expired drafts and partial failures. The inherited AS-06 frontend safety gate must remain closed until backend invariants and integration tests pass; enforce unsafe-path restrictions server-side as needed. Do not remove the gate merely to demonstrate a UI journey. Do not change payment providers, settlement or commercial rules. Separate payment state from booking state; never equate paid with confirmed.

**Confirmation:** Retrieve by genuine reference and authenticated customer, unify unknown/foreign responses without exposing records, use private/no-store responses, and ensure refresh/direct links perform reads only. Reconcile notification booking-ID links with reference navigation and dealer/personal customer history where relevant. Test stale responses, account switches, unknown status, cancellation, network failure and payment/booking state independence. Provide print/download only when safe.

**Report workspace and lifecycle:** Reconcile provider-owner middleware with assigned active inspector permissions and existing organization RBAC; no unrestricted provider access. Inspect actual canonical checklist (previous checkpoint reported 150 items across 12 categories), validate applicable items, explicit not-inspected states, comments for adverse/uninspected findings, duplicates and completeness. Never default to pass; include recorded zero scores and distinguish missing values. Persist report, checklist, version, status history and event atomically using existing transaction patterns. Enforce uniqueness and immutable submitted versions; amendments require authorized revision, reason, timestamps and audit trail. Reconcile QA approval/publication with report-ready status; customers must not receive drafts, internal notes or unapproved versions contrary to existing rules. Test concurrent submission, rollback on partial failure, unauthorized modification, assignment changes and cross-customer retrieval.

**Private evidence and PDF:** Use existing storage architecture with private buckets, authorized record associations, file size/type/content validation, safe object keys, short-lived signed access or authenticated streaming. Prevent arbitrary external URLs, cross-tenant object references, executable uploads and SSRF. Preserve draft data on upload failure; handle orphan cleanup and replacement before submission. Audit previously issued public links and legacy listing report paths; revoke or migrate only in authorized environments. Keep public share-token exposure disabled unless a separately approved secure sharing policy exists. Reconcile PDF binary endpoint, client helper, MIME/content-disposition, authorization, caching and legacy callers. Preserve complete findings and recommendations, pagination, character encoding and approved branding; no fabricated signatures, certificates or accreditation. Test generated PDF contents and rendering, unauthorized download and the inherited PDF-upload contract validator. Update a stale contract only with documented intentional replacement and equivalent or stronger behavioural tests.

**Notifications:** Use genuine committed backend events, stable deduplication keys, correct recipient and authorized deep links. Record actual delivery state; retry safely, prevent duplicate messages and ensure failures do not corrupt booking/report status. Do not introduce unconfigured SMS/email providers or claim delivery from enqueue alone.

## 0.4 White-label and operational governance safeguards

Extend existing provider identity, not a second tenant/account system. Distinguish draft branding from approved published branding; validate assets and colours server-side, contrast in both themes, safe fallback, audit actor/reason/version, and suspension/revocation. Resolve tenant from authorized context, not arbitrary client IDs; prevent CSS/HTML/script injection and unsafe remote asset fetching. Use approved identity consistently on profile, booking, dashboard and report; preserve historical report branding/version where appropriate. Keep KAYARD attribution, verification semantics, platform navigation and security notices platform-controlled. Admin approval and compliance actions must not grant unrestricted editing of independent provider operations. Separate provider owner, staff, assigned inspector, customer and admin permissions using existing roles. Garage and roadside workflows must retain their actual domain-specific status transitions; unify customer presentation without forcing incompatible records into a duplicate booking engine. Do not introduce dispatch, guaranteed arrival, unsupported payments or automatic provider acceptance.

## 0.5 Execution checkpoints and dependency gates

Maintain `docs/as-consolidation/EXECUTION-STATE.md`, `DEFECT-REGISTER.md`, `TEST-EVIDENCE.md` and a phase acceptance matrix. At the end of each work package record exact local commit/diff, changed files, migrations, commands and exit codes, pass/fail/skip counts, unresolved issues, next command and next work package. Local commits are allowed for checkpoints; no remote writes. Update these files before context exhaustion or interruption. On resumption read them, inspect git status and rerun relevant checks; do not repeat completed work or trust stale evidence. Continue independent safe work when blocked, but do not advance a dependent release gate. The work package order below permits design preparation early, but transactional/security foundations must be resolved before enabling booking/report submission or declaring dependent phases stable. Do not stop at an audit or ask for routine implementation approval; stop for genuinely missing authorization, destructive actions, unresolved business-policy conflicts or external blockers.

## 0.6 Evidence-based final release gate

Run the real frontend/backend typecheck, lint, unit, integration, database/RLS, browser E2E, validators, security scans and production build using the declared runtime. Record exact commands, environment, SHA, test counts, skips and artifacts. Test concurrent operations with actual isolated database transactions, not mocks alone. Test direct API and RLS access with separate customer/provider/staff/admin identities. Verify desktop/tablet/mobile and light/dark with screenshots, keyboard navigation, contrast, loading/error/empty states. Test payment callbacks only through existing supported test configuration, including duplicate/out-of-order events where applicable. Run cross-module regression for existing marketplace/account/dealer flows affected by shared code. Check for secrets, production endpoints in tests, migration drift and untracked generated files. Never weaken tests or report a blocked suite as passing. A green static check is not a runtime certification.

Deliver a complete corrected source ZIP (exclude secrets, node_modules, caches, build artifacts unless explicitly required), archive checksum, exact local source revision, migration inventory and application order, environment setup instructions, change log, test evidence, remaining blockers and next steps. Preserve prior reports and include all required deliverables below. Distinguish local release-candidate certification from production verification. No production release is authorized by this prompt. If incomplete, label the archive PARTIAL and retain safety gates. Stop after AS-24 and final reporting; await explicit approval before any push, merge or deployment.

---

# 1. MISSION

Act as the principal software architect, senior full-stack engineer, UI/UX designer, database engineer, security engineer and QA lead responsible for completing and consolidating the entire KAYARD Auto Services platform.

Your assignment is to audit, repair, complete, integrate and professionally refine the entire Auto Services ecosystem, covering AS-01 through AS-24.

This is one coordinated implementation assignment.

The finished system must be a premium, professional, secure and fully functional automotive services marketplace, not a collection of disconnected pages or partially implemented features.

Every feature must work end to end:

Frontend → API → Authentication → Authorization → Business Logic → Database → Storage → Notifications → User Interface.

The platform must support independent automotive service providers operating under their own approved business identity through a controlled KAYARD-powered white-label system.

**Do not merely produce an audit report or a design proposal. Implement the identified work, correct the defects, integrate the workflows and verify the results.**

---

# 2. PROJECT RULES — NON-NEGOTIABLE

Before making changes, establish the actual state of the project.

Use the latest complete project source and all available implementation reports.

The following rules apply throughout the assignment:

1. Preserve the existing KAYARD application architecture.
2. Preserve working functionality.
3. Reuse existing components, APIs, services, database structures and business logic wherever possible.
4. Do not build duplicate modules or parallel workflows.
5. Do not replace existing functionality without a demonstrated technical reason.
6. Do not modify unrelated KAYARD marketplace modules.
7. Preserve the existing authentication and account architecture.
8. Preserve database security and RLS protections.
9. Make only necessary database migrations.
10. Do not introduce new customer account types.
11. Do not introduce unauthorized payment providers or payment arrangements.
12. Do not turn KAYARD into a repair operator, inspection operator or roadside dispatch company.
13. Independent service providers perform the actual work.
14. KAYARD provides marketplace discovery, platform technology, booking workflows, provider management and trust infrastructure.
15. Provider verification means that submitted identity and evidence have been reviewed. It does not guarantee workmanship or vehicle condition.
16. Never fabricate providers, ratings, reviews, prices, appointments, availability, inspection results, qualifications or notifications.
17. Do not deploy, modify production databases or change live customer data without explicit authorization.
18. Do not push to GitHub.
19. Do not remove or weaken tests to make the project appear healthy.
20. Do not report a feature as complete unless it has been implemented and appropriately verified.

Where a requirement conflicts with existing architecture or business rules, identify the conflict and choose the safest compatible implementation.

---

# 3. STAGE ONE — COMPLETE PROJECT AUDIT

Perform a comprehensive audit of the entire Auto Services implementation.

Inspect:

- Every AS-01–AS-24 route and screen.
- Navigation and route configuration.
- Shared components.
- Customer-facing pages.
- Provider-facing pages.
- Inspector workflows.
- Administrative workflows.
- API routes and request/response contracts.
- Backend services.
- Database tables and relationships.
- Migrations and indexes.
- RLS and authorization policies.
- Storage and upload policies.
- Authentication and session handling.
- Notifications.
- Existing integrations.
- Validation logic.
- Automated tests.
- Project validators.
- Design tokens and themes.
- Responsive layouts.

Inspect actual source code and runtime behaviour rather than relying on previous implementation reports.

### Identify and document:

- Fully implemented features.
- Partially implemented features.
- Frontend-only features.
- Backend-only functionality.
- Broken routes and navigation.
- Disconnected buttons and actions.
- Mock or hardcoded production data.
- Duplicate components and services.
- Inconsistent business logic.
- Missing validation.
- Missing persistence.
- Missing authorization.
- Security vulnerabilities.
- Incomplete database relationships.
- Broken workflow transitions.
- Missing loading and error states.
- Incomplete mobile experiences.
- Inconsistent visual design.
- Dead code and obsolete implementations.
- Missing automated tests.

### Previous phase reconciliation

Pay particular attention to the previously reported AS-04 scheduling and AS-05 provider-selection defects.

Investigate:

- Kenya timezone consistency.
- Appointment duration and overlapping bookings.
- Concurrent booking protection.
- Provider eligibility.
- Exact service-area coverage.
- Appointment availability revalidation.
- Secure draft persistence.
- Provider-selection compatibility.
- Final submission integrity.
- Booking reference and status retrieval.
- Inspection report security.

Also inspect the implementation reports for AS-01 through AS-08 and identify discrepancies between reported and actual functionality.

Do not assume any phase is certified.

Produce a baseline audit document before beginning implementation.

---

# 4. STAGE TWO — UNIFIED KAYARD DESIGN SYSTEM

Create one coherent premium design language for the complete Auto Services platform.

## 4.1 Brand foundation

Preserve KAYARD's established identity:

- Deep teal and turquoise.
- White and pale-teal backgrounds.
- Existing brand logo and visual identity.
- Professional automotive marketplace positioning.

Do not replace the established colour and background foundations.

Improve the quality of the design without changing KAYARD into an unrelated brand.

## 4.2 Visual direction

Target the standard of a premium international automotive technology platform.

Use:

- Professional typography.
- Refined spacing.
- Consistent content widths.
- Modern card and panel design.
- Clear visual hierarchy.
- Premium vehicle and service imagery.
- Clean icons.
- Restrained borders and shadows.
- Clear form layouts.
- Consistent buttons.
- Professional status indicators.
- Useful empty states.
- Clear error and success states.
- Subtle, purposeful interactions.

Avoid:

- Excessive gradients.
- Overly decorative layouts.
- Unnecessary animations.
- Inconsistent cards.
- Cluttered dashboards.
- Oversized marketing sections in operational pages.
- Excessive visual density.
- Unrelated design systems between modules.

## 4.3 Shared design components

Consolidate or create reusable components for:

- Global Auto Services navigation.
- Responsive side navigation.
- Journey progress.
- Vehicle information.
- Location information.
- Appointment summaries.
- Provider cards.
- Provider verification.
- Service capability indicators.
- Pricing summaries.
- Booking status.
- Booking timelines.
- Inspection checklists.
- Evidence galleries.
- Report findings.
- Customer notifications.
- Search and filters.
- Tables and pagination.
- Forms and validation.
- Loading and error states.
- Confirmation panels.
- Empty states.

Reuse existing components where appropriate.

## 4.4 Responsive and accessible experience

Verify:

- Desktop.
- Tablet.
- Mobile.
- Existing light theme.
- Existing dark theme, if supported.

Ensure:

- Readable typography.
- Proper contrast.
- Keyboard accessibility.
- Accessible form labels.
- Clear focus states.
- Responsive navigation.
- No horizontal overflow.
- Touch-friendly controls.

The design must be consistent across every Auto Services route.

---

# 5. STAGE THREE — COMPLETE CUSTOMER EXPERIENCE

Consolidate and complete AS-01–AS-15.

## AS-01 — Auto Services Homepage

Build a premium Auto Services discovery experience.

Include:

- Professional introduction.
- Clear service categories.
- Pre-purchase inspection entry point.
- Garage and service discovery.
- Roadside assistance information.
- Genuine provider discovery.
- Clear service explanations.
- Trust and verification information.
- Functional calls to action.

Make the homepage feel like an automotive marketplace, not a generic marketing landing page.

Clearly explain that independent providers perform the actual services.

## AS-02 — Vehicle Selection

Ensure:

- Genuine vehicle catalogue.
- Make and model selection.
- Model year.
- Registration information.
- Supported additional vehicle details.
- Manual entry fallback where appropriate.
- Strong validation.
- Persistent customer selection.
- Secure ownership.

Do not invent vehicle catalogue data.

## AS-03 — Inspection Location

Ensure:

- County.
- Town.
- Estate or neighbourhood.
- Street, building or landmark.
- Optional directions.
- Map and pin integration where supported.
- Manual address fallback.
- Correct coordinate handling.
- Secure location persistence.

Never expose private customer addresses publicly.

## AS-04 — Inspection Scheduling

Implement one authoritative scheduling system.

Ensure:

- Kenya timezone handling.
- Provider working hours.
- Genuine available dates.
- Genuine available time slots.
- Valid appointment intervals.
- Provider capacity.
- Appointment duration.
- Overlap protection.
- Conflict handling.
- Concurrent booking protection.
- Availability refresh.
- Correct revalidation at submission.

Do not rely on frontend-generated availability.

## AS-05 — Inspector Selection

Ensure:

- Genuine eligible providers.
- Provider search.
- Relevant filters.
- Complete provider profiles.
- Actual verification information.
- Genuine qualifications and evidence.
- Genuine reviews and ratings.
- Real service capability.
- Exact service-area coverage.
- Package compatibility.
- Schedule compatibility.
- Provider switching.
- Secure selection persistence.

Never use a county match alone as proof of service coverage.

## AS-06 — Review and Submit

Consolidate all previous customer selections.

Show:

- Vehicle.
- Location.
- Appointment.
- Inspector.
- Package.
- Actual configured price.
- Relevant booking terms.

Perform authoritative backend validation.

Prevent duplicate submissions and invalid booking creation.

## AS-07 — Booking Confirmation

Use the actual backend booking record.

Display:

- Genuine booking reference.
- Actual status.
- Vehicle.
- Location.
- Appointment.
- Inspector.
- Package.
- Price and payment status where supported.
- Next steps.

Support page refresh and reopening.

Do not display a successful booking based only on frontend state.

## AS-08 — Inspection Report

Complete the inspector and customer report workflows.

Include:

- Authorized inspector access.
- Structured findings.
- Actual inspection observations.
- Inspection categories.
- Supporting photographs.
- Incomplete/not-inspected indicators.
- Evidence security.
- Explicit submission.
- Revision history where supported.
- Customer-owned access.
- Professional printable or downloadable reports where supported.

Never fabricate inspection findings, measurements, certificates or standards.

## AS-09–AS-10 — Garage Discovery

Consolidate the garage discovery and garage profile experience.

Ensure customers can:

- Discover genuine garages.
- Search by location.
- Search by relevant service capability.
- Filter using actual available information.
- View garage profiles.
- View genuine services.
- View actual business contact details.
- View genuine operating hours where available.
- View actual ratings and reviews where available.
- Understand the provider's service coverage.
- Contact the business through supported channels.

Garage profiles must display the correct business identity and KAYARD platform attribution.

Do not invent services, opening hours, reviews, prices or locations.

## AS-11–AS-12 — Roadside Assistance

Complete the roadside assistance discovery and request workflow within the existing business model.

Ensure:

- Clear roadside service categories.
- Genuine provider discovery.
- Location and incident information collection.
- Supported service-area matching.
- Provider capability validation.
- Clear request submission.
- Genuine request reference.
- Actual request status.
- Customer request history.
- Provider-side request visibility where authorized.
- Clear communication of next steps.

Respect the established business boundary:

**KAYARD does not operate a roadside dispatch fleet or personally provide roadside services.**

Do not invent automatic dispatch, guaranteed arrival times, live tracking, service pricing or provider acceptance.

Only implement assignment or response mechanisms supported by the existing provider workflow.

## AS-13–AS-15 — Customer Bookings

Consolidate the customer booking experience across inspection, garage and roadside workflows.

Build or complete:

- Customer booking overview.
- Booking details.
- Booking history.
- Status tracking.
- Booking timelines.
- Relevant service information.
- Provider details.
- Inspection report access.
- Supported contact actions.
- Appropriate cancellation or rescheduling controls only where existing business rules permit.

Ensure every customer sees only their own authorized records.

Do not create separate duplicate booking systems where existing unified structures can support the workflow.

Ensure each booking type has the correct status transitions and data requirements.

---

# 6. STAGE FOUR — PROVIDER ONBOARDING AND OPERATIONS

Consolidate and complete AS-16–AS-22.

## AS-16–AS-18 — Provider Onboarding

Build a complete provider onboarding experience.

Support the existing authorized provider categories, including garages, inspection providers and roadside service providers.

Audit the current account and provider architecture before making changes.

### Onboarding workflow

Include:

- Business information.
- Legal or registration details where required by existing policy.
- Contact information.
- Business location.
- Service locations and coverage.
- Service categories.
- Actual service capabilities.
- Relevant qualifications.
- Required identity and supporting documents.
- Business logo and images.
- Application review.
- Application status.
- Missing information.
- Resubmission where supported.
- Approval or rejection communication.

Enforce secure document uploads and access controls.

Do not automatically mark an applicant as verified because a form was completed.

### Provider status

Use genuine backend status values.

Clearly distinguish:

- Draft.
- Submitted.
- Under review.
- Additional information required.
- Approved.
- Rejected.
- Suspended.
- Inactive.

Use only status values supported by the actual workflow.

## AS-19–AS-22 — Provider Operations

Build or complete the provider operations platform.

The provider portal should feel like a professional business command centre, not a marketing website.

### Provider dashboard

Show only genuine authorized business data:

- Business profile.
- Application and verification status.
- Active services.
- Incoming requests.
- Assigned bookings.
- Upcoming appointments.
- Completed work.
- Pending reports.
- Customer interactions.
- Operational notifications.
- Performance indicators where real data exists.

### Service management

Allow authorized providers to manage:

- Service categories.
- Service descriptions.
- Actual service capabilities.
- Service locations.
- Coverage areas.
- Operating hours.
- Available staff or inspectors where supported.
- Service packages.
- Configured pricing where the existing model supports it.
- Service availability.

Do not let providers claim services they have not been approved or configured to offer.

### Booking management

Ensure providers can:

- View authorized incoming requests.
- Review relevant customer and vehicle information.
- View appointment details.
- Respond through supported workflow actions.
- Accept or reject requests where the business rules permit.
- Manage assigned appointments.
- Update permitted statuses.
- Access assigned inspection work.
- Submit inspection reports.
- Review completed work.

Every status transition must be validated by the backend.

### Staff and inspector management

Where supported by the existing provider architecture, implement:

- Staff profiles.
- Inspector qualifications.
- Staff assignments.
- Availability.
- Working schedules.
- Permission management.
- Assignment visibility.
- Staff activity records.

Do not create unnecessary account types or bypass existing authorization.

### Provider reporting

Provide relevant operational summaries based on actual data:

- Booking volumes.
- Completed work.
- Pending requests.
- Appointment activity.
- Service performance.
- Report completion.
- Genuine customer feedback.

Do not fabricate analytics or display invented statistics.

---

# 7. STAGE FIVE — KAYARD-POWERED WHITE-LABEL SYSTEM

Implement a controlled multi-provider branding capability.

This is a core platform requirement.

## 7.1 Provider branding settings

Allow eligible providers to configure:

- Business name.
- Logo.
- Approved primary colour.
- Approved secondary colour.
- Business description.
- Contact information.
- Business imagery.
- Service identity.

Provide a live preview before publishing.

Validate uploaded files and branding settings.

## 7.2 Branding presentation

Apply approved provider branding to supported:

- Provider profile.
- Provider-specific service experience.
- Provider dashboard.
- Customer booking details.
- Provider-facing communication templates.
- Inspection report presentation.

Use a clear endorsement:

**Powered by KAYARD**

Provider branding must never:

- Impersonate KAYARD.
- Remove required KAYARD attribution.
- Misrepresent platform verification.
- Override platform security notices.
- Create misleading claims about who performs the service.
- Alter platform-controlled account permissions.

KAYARD remains the marketplace and platform operator.

## 7.3 White-label administration

Build platform-controlled branding governance.

Support:

- Default KAYARD theme.
- Provider branding configuration.
- Preview.
- Submission for approval where required.
- Approval.
- Rejection.
- Suspension of branding.
- Safe fallback to KAYARD branding.
- Branding change history.

## 7.4 Tenant isolation

Provider branding must be resolved from an authorized provider or booking context.

Enforce:

- Provider ownership.
- Tenant isolation.
- Safe asset storage.
- Server-side authorization.
- Validated branding values.
- No cross-provider data exposure.
- No arbitrary client-controlled tenant switching.

Do not create separate independent application deployments for providers unless the existing architecture specifically requires it.

---

# 8. STAGE SIX — KAYARD ADMINISTRATION

Consolidate and complete AS-23–AS-24.

Create a professional KAYARD administration experience for managing the Auto Services ecosystem.

This is a platform command centre, not a public-facing website.

## 8.1 Administrative dashboard

Show genuine platform information:

- Total providers.
- Pending provider applications.
- Approved providers.
- Suspended providers.
- Service categories.
- Active customer requests.
- Inspection bookings.
- Garage activity.
- Roadside requests.
- Submitted inspection reports.
- Outstanding administrative tasks.
- Operational alerts.

All metrics must originate from actual authorized backend queries.

## 8.2 Provider administration

Provide authorized administrators with:

- Provider directory.
- Provider profiles.
- Application review.
- Verification evidence review.
- Approval and rejection.
- Request for additional information.
- Suspension and reinstatement.
- Service capability review.
- Service coverage review.
- Branding approval.
- Provider activity history.

Sensitive documents must remain private and access-controlled.

## 8.3 Marketplace administration

Support management of:

- Service categories.
- Service taxonomy.
- Provider visibility.
- Marketplace listings.
- Service capability requirements.
- Platform content.
- Provider presentation.
- Existing approved platform settings.

Do not introduce arbitrary business rules that conflict with existing provider operations.

## 8.4 Booking and workflow administration

Provide authorized administrative visibility into:

- Inspection bookings.
- Garage-related requests.
- Roadside assistance requests.
- Booking statuses.
- Provider responses.
- Assigned work.
- Completed work.
- Inspection report submissions.
- Disputes or escalations where existing infrastructure supports them.

Administrative actions must be permission-controlled and auditable.

## 8.5 Administration security

Enforce:

- Role-based access.
- Server-side authorization.
- Existing admin permission architecture.
- RLS.
- Sensitive evidence protection.
- Audit logs.
- Secure administrative actions.
- Separation of administrative and provider permissions.

Do not grant all administrative powers to every staff or provider account.

---

# 9. STAGE SEVEN — BACKEND AND DATABASE CONSOLIDATION

Audit and consolidate the complete backend architecture.

Trace each feature from the UI to its authoritative data source.

Review:

- API routes.
- Request and response schemas.
- Backend validation.
- Business services.
- Database relationships.
- Migrations.
- Indexes.
- Unique constraints.
- Transactions.
- Status transitions.
- RLS.
- Storage.
- Notifications.
- Audit records.

### Core requirements

1. Every important action must persist correctly.
2. Every customer record must have correct ownership.
3. Every provider record must have correct ownership.
4. Every inspector assignment must be authorized.
5. Every booking must have valid state transitions.
6. Every report must be linked to the correct booking.
7. Every upload must be securely associated with its authorized record.
8. Every provider brand must be tenant-scoped.
9. Every notification must reflect a genuine backend event.
10. Every administrative action must be authorized and auditable.

### Scheduling and concurrency

Ensure one authoritative availability and booking implementation.

Use appropriate transactional safeguards and database constraints.

Test simultaneous requests for the same appointment.

Prevent overlapping appointments according to the actual configured appointment duration and provider capacity.

### Data integrity

Use server-side validation for:

- Prices.
- Availability.
- Provider status.
- Service capability.
- Service coverage.
- Booking ownership.
- Report ownership.
- Branding configuration.
- Status transitions.

Never trust these values simply because they were sent by the browser.

### Migrations

Only create migrations when necessary.

Ensure migrations are:

- Reviewed.
- Ordered.
- Safe for existing data.
- Consistent with the current schema.
- Idempotent where appropriate.
- Covered by relevant tests.

Do not automatically run migrations against a hosted production database.

---

# 10. STAGE EIGHT — NOTIFICATIONS AND COMMUNICATION

Audit the existing notification infrastructure.

Integrate genuine events where supported:

- Provider application submitted.
- Provider application reviewed.
- Additional information requested.
- Provider approved or rejected.
- New booking request.
- Provider response.
- Booking status changed.
- Appointment updated.
- Inspection report submitted.
- Inspection report available.
- Supported customer communications.

Ensure:

- Correct recipient.
- Correct event.
- Correct content.
- Duplicate prevention.
- Delivery status tracking where available.
- Failure handling.
- Secure message content.

Do not claim an SMS, email or notification was sent unless the actual service confirms it.

Do not introduce an unconfigured third-party messaging provider.

---

# 11. STAGE NINE — SECURITY, PRIVACY AND TRUST

Conduct a complete security audit of the Auto Services platform.

Test:

- Customer accessing another customer's bookings.
- Provider accessing another provider's records.
- Inspector accessing unassigned work.
- Customer modifying inspector reports.
- Provider modifying verification status.
- Unauthorized branding changes.
- Unauthorized administrative actions.
- Public access to private evidence.
- Public exposure of customer addresses.
- API requests with forged ownership identifiers.
- Unauthorized status transitions.
- Duplicate booking submissions.
- Cross-tenant access.

Verify:

- Authentication.
- Authorization.
- RLS.
- API validation.
- Storage policies.
- Session handling.
- Audit trails.
- Sensitive information handling.

Preserve the existing account model.

Do not weaken security to solve UI or integration problems.

Document every security defect and fix it before declaring the affected workflow ready.

---

# 12. STAGE TEN — COMPLETE END-TO-END TESTING

Create a comprehensive test matrix across all 24 stages.

### Customer inspection journey

Test:

AS-01 → AS-02 → AS-03 → AS-04 → AS-05 → AS-06 → AS-07 → AS-08.

Test the full workflow using the supported test environment, including actual backend persistence and authorized retrieval.

### Garage journey

Test:

AS-09 → AS-10.

Discover a genuine garage, open its profile, inspect its actual capabilities and complete supported customer interactions.

### Roadside journey

Test:

AS-11 → AS-12.

Discover an eligible provider, submit a supported request, and verify the actual backend request status and provider-side visibility.

### Customer booking journey

Test:

AS-13 → AS-14 → AS-15.

Verify booking visibility, details, history, status and supported actions for the correct customer.

### Provider journey

Test:

AS-16 → AS-17 → AS-18 → AS-19 → AS-20 → AS-21 → AS-22.

Verify onboarding, application review, approval, branding, services, operational dashboard, bookings and assigned work.

### Administration journey

Test:

AS-23 → AS-24.

Verify administrative access, provider governance, platform controls and authorized actions.

### Cross-cutting tests

Test:

- Invalid input.
- Missing required data.
- Expired drafts.
- Network failure.
- Duplicate submission.
- Concurrent booking.
- Provider becoming unavailable.
- Invalid service coverage.
- Unauthorized access.
- Cross-provider access.
- Cross-customer access.
- Failed evidence upload.
- Notification failure.
- Invalid branding configuration.
- Mobile layout.
- Theme consistency.
- Page refresh and state recovery.

---

# 13. STAGE ELEVEN — VISUAL AND FUNCTIONAL QUALITY ASSURANCE

Inspect every AS-01–AS-24 route.

For each route verify:

- Correct navigation.
- Correct content.
- Correct design system.
- Correct loading state.
- Correct error state.
- Correct empty state.
- Correct success state.
- Working buttons.
- Working forms.
- Working filters.
- Working search.
- Working pagination where applicable.
- Working backend actions.
- Correct permissions.
- Correct responsive layout.

Find and fix:

- Broken routes.
- Dead buttons.
- Duplicate pages.
- Inconsistent components.
- Misleading labels.
- Hardcoded production data.
- Layout overflow.
- Missing mobile controls.
- Incorrect status displays.
- Missing error recovery.
- Unnecessary features.
- Dead code.

Do not add features simply to make the dashboard look more impressive.

Every feature must solve a real workflow requirement.

---

# 14. STAGE TWELVE — IMPLEMENTATION EXECUTION STRATEGY

Although this is one master assignment, execute it in controlled internal work packages.

Do not make one uncontrolled rewrite.

Use the following sequence:

**WORK PACKAGE 1 — Baseline and architecture**
- Complete audit.
- Dependency mapping.
- Route and API inventory.
- Database and security assessment.
- Baseline test results.

**WORK PACKAGE 2 — Shared design system**
- Consolidate design tokens.
- Shared components.
- Navigation.
- Responsive layouts.
- Theme consistency.

**WORK PACKAGE 3 — Customer inspection journey**
- AS-01–AS-08.
- Resolve inherited defects.
- Integrate booking and reporting.

**WORK PACKAGE 4 — Garage and roadside services**
- AS-09–AS-12.
- Complete customer discovery and request workflows.

**WORK PACKAGE 5 — Customer booking management**
- AS-13–AS-15.
- Unified customer booking experience.

**WORK PACKAGE 6 — Provider onboarding**
- AS-16–AS-18.
- Application and verification workflow.

**WORK PACKAGE 7 — Provider operations**
- AS-19–AS-22.
- Business dashboard and operational functionality.

**WORK PACKAGE 8 — Provider white-label**
- Branding settings.
- Approval.
- Tenant isolation.
- Branded customer experiences and reports.

**WORK PACKAGE 9 — KAYARD administration**
- AS-23–AS-24.
- Governance and administrative operations.

**WORK PACKAGE 10 — Final integration**
- End-to-end workflow testing.
- Security regression.
- Visual QA.
- Production build.
- Final certification.

After each work package:

1. Run relevant tests.
2. Check affected routes.
3. Check API contracts.
4. Check security.
5. Check regressions.
6. Fix newly introduced defects.
7. Record completed work.
8. Continue only when the package is stable.

If a dependency is blocked, continue with independent work where safe, but clearly identify the blocked dependency. Do not bypass a security or data-integrity gate.

---

# 15. REQUIRED DELIVERABLES

Create clear implementation and audit reports in the project documentation.

At minimum:

1. KAYARD_AUTO_SERVICES_BASELINE_AUDIT.md
2. KAYARD_AUTO_SERVICES_ARCHITECTURE_MAP.md
3. KAYARD_AUTO_SERVICES_DESIGN_CONSOLIDATION.md
4. KAYARD_CUSTOMER_WORKFLOWS_REPORT.md
5. KAYARD_PROVIDER_WORKFLOWS_REPORT.md
6. KAYARD_WHITE_LABEL_IMPLEMENTATION_REPORT.md
7. KAYARD_ADMINISTRATION_REPORT.md
8. KAYARD_SECURITY_AND_DATA_INTEGRITY_REPORT.md
9. KAYARD_END_TO_END_TEST_REPORT.md
10. KAYARD_AUTO_SERVICES_FINAL_ACCEPTANCE_REPORT.md

### Final acceptance matrix

Provide a complete matrix:

| Phase | Feature area | Frontend | Backend | Security | End-to-end tests | Status |
|---|---|---|---|---|---|---|
| AS-01 | Auto Services homepage | Result | Result | Result | Result | Verdict |
| AS-02 | Vehicle selection | Result | Result | Result | Result | Verdict |
| AS-03 | Inspection location | Result | Result | Result | Result | Verdict |
| AS-04 | Scheduling | Result | Result | Result | Result | Verdict |
| AS-05 | Inspector selection | Result | Result | Result | Result | Verdict |
| AS-06 | Review and submit | Result | Result | Result | Result | Verdict |
| AS-07 | Confirmation | Result | Result | Result | Result | Verdict |
| AS-08 | Inspection report | Result | Result | Result | Result | Verdict |
| AS-09 | Garage discovery | Result | Result | Result | Result | Verdict |
| AS-10 | Garage profiles | Result | Result | Result | Result | Verdict |
| AS-11 | Roadside discovery | Result | Result | Result | Result | Verdict |
| AS-12 | Roadside requests | Result | Result | Result | Result | Verdict |
| AS-13 | Customer booking overview | Result | Result | Result | Result | Verdict |
| AS-14 | Booking details and tracking | Result | Result | Result | Result | Verdict |
| AS-15 | Booking history and actions | Result | Result | Result | Result | Verdict |
| AS-16 | Provider onboarding | Result | Result | Result | Result | Verdict |
| AS-17 | Provider application | Result | Result | Result | Result | Verdict |
| AS-18 | Provider verification | Result | Result | Result | Result | Verdict |
| AS-19 | Provider dashboard | Result | Result | Result | Result | Verdict |
| AS-20 | Provider service management | Result | Result | Result | Result | Verdict |
| AS-21 | Provider booking operations | Result | Result | Result | Result | Verdict |
| AS-22 | Provider reports and operations | Result | Result | Result | Result | Verdict |
| AS-23 | KAYARD administration | Result | Result | Result | Result | Verdict |
| AS-24 | Administrative governance | Result | Result | Result | Result | Verdict |

Also provide a separate white-label acceptance matrix and a cross-module regression report.

---

# 16. CERTIFICATION RULES

Use these verdicts:

**CERTIFIED**
- Feature implemented.
- Backend integration verified.
- Authorization verified.
- Relevant tests passed.
- No unresolved critical defects.
- Relevant user workflow verified.

**PARTIALLY IMPLEMENTED**
- Some functionality works.
- One or more required integrations or tests remain incomplete.
- Known limitations are documented.

**NOT CERTIFIED**
- Core functionality is broken.
- Security is inadequate.
- Backend integration is missing.
- Critical workflow cannot be completed.
- Required validation has failed.

**BLOCKED**
- Verification or implementation cannot proceed because an external dependency, missing configuration, unavailable service or authorization is required.

Do not mark a whole phase certified based on a successful frontend build alone.

Distinguish between:
- Implemented.
- Unit tested.
- Integration tested.
- End-to-end tested.
- Visually verified.
- Production verified.

Never claim production verification if no authorized production environment was tested.

---

# 17. FINAL RESTRICTIONS AND COMPLETION RULE

Do not:

- Push to GitHub.
- Deploy to production.
- Modify hosted production databases.
- Change live customer records.
- Introduce unauthorized payment flows.
- Introduce new customer account types.
- Build a parallel authentication system.
- Weaken RLS.
- Invent business data.
- Fabricate reviews, prices or service availability.
- Claim unverified integrations work.
- Remove existing tests to obtain passing results.
- Rewrite unrelated KAYARD modules.
- Add unnecessary features outside the defined scope.

Preserve all working functionality.

Use the actual installed dependencies and project runtime.

Run the project's real typecheck, lint, test, validation and build commands.

If something cannot be tested, state exactly why.

## FINAL OBJECTIVE

Deliver one fully integrated KAYARD Auto Services platform covering AS-01–AS-24.

It must provide:

1. A premium KAYARD customer marketplace.
2. A complete pre-purchase inspection journey.
3. Garage discovery and service profiles.
4. Roadside assistance discovery and supported request management.
5. Unified customer bookings.
6. Complete provider onboarding and verification.
7. Professional provider operational dashboards.
8. KAYARD-powered provider white-label branding.
9. Central KAYARD administration and governance.
10. Secure backend, database, storage and authorization.
11. Functional end-to-end workflows.
12. Consistent responsive design across the platform.

**The final product must look premium, behave professionally, preserve KAYARD's identity, support independent provider branding, and work reliably from frontend to backend.**

Begin with the actual project audit, then implement the work packages systematically. Do not stop after producing the audit. Continue through implementation, integration, testing and final reporting wherever the environment and authorization permit.

Do not push or deploy. Leave the project locally ready for review and explicit approval.