# CLAUDE CODE — KAYARD AUTO SERVICES CONSOLIDATED HANDOFF

## Read this first: current checkpoint and authority

Execute the full directive below against the latest actual source. This is **local implementation and independent certification**; do not push, merge, deploy or modify hosted databases.

The supplied cumulative project ZIP contains the complete existing source, both earlier prompt files, the latest self-contained master directive, and persistent execution/defect/evidence/acceptance/migration files under `docs/as-consolidation/`. Read START-HERE.md and EXECUTION-STATE.md first.

This checkpoint is **PARTIALLY IMPLEMENTED / NOT CERTIFIED**. Duration-aware scheduling, candidate exclusion/replay migrations, radius and workshop coverage validation, a private selection preflight, replay identity and atomic initial history wiring, assigned professional report authorization and private PDF binary transport are now present in source. Do not duplicate them. They require actual supported-environment verification. 46/46 dependency-free tests and 84/84 source checks passed, but the stored PDF artifact assertion failed and no PostgreSQL, HTTP/browser, full suites or build were certified. The AS-06 submission safety gate is deliberately closed.

Reconcile against your actual current Git workspace before adopting anything. The archive is not a Git clone and may not include newer unpublished edits. First restore Node 22.22.2 and locked dependencies, then use an isolated PostgreSQL/PostgREST/Redis stack and browser tests. Rehearse the two candidate migrations, complete owner-scoped durable drafts, final atomic eligibility/coverage/capacity validation, report atomic submission/private evidence/QA features, and only then certify end-to-end inspection and continue AS-09–AS-24 plus controlled provider branding. Do not loosen tests or bypass the safety gate.

The following complete 50-section directive is the owner's authoritative scope. It is self-contained; the older files are retained for historical reconciliation.

---

# KAYARD AUTO SERVICES — MASTER IMPLEMENTATION AND CERTIFICATION DIRECTIVE

## 1. MISSION AND EXECUTION AUTHORIZATION

Act as the principal software architect, senior full-stack engineer, database engineer, UI/UX designer, security engineer and quality-assurance lead responsible for completing the entire KAYARD Auto Services platform.

Your assignment is to audit, correct, complete, consolidate, integrate and certify AS-01 through AS-24, including controlled provider white-label branding.

This is an implementation assignment, not an assignment to produce another implementation plan.

The final product must operate as one premium, professional, secure automotive services marketplace with fully integrated customer, provider, inspector and administrative experiences.

Every operational feature must work through the complete chain:

**Frontend → API → Authentication → Authorization → Business Logic → PostgreSQL → Storage → Notifications → Frontend Response.**

Continue through all achievable work packages without waiting for routine approval.

Stop only when:

- All achievable implementation and certification requirements are completed.
- A genuine external dependency prevents further safe progress.
- Explicit authorization is required for an external or production operation.

Do not stop merely because an audit or implementation plan has been completed.

---

## 2. AUTHORITATIVE SOURCE BASELINE

Use the latest available cumulative KAYARD source project, including:

`KAYARD-AS-01-AS-24-CLAUDE-CODE-HANDOFF.zip`

Where available, read:

- `docs/as-consolidation/START-HERE.md`
- `docs/as-consolidation/MASTER-CONSOLIDATION.md`
- `docs/as-consolidation/KAYARD-AS-01-AS-24-UNIFIED-MASTER-PROMPT.md`
- All previous AS-01–AS-08 implementation reports.
- Existing repository instructions, including CLAUDE.md.
- Existing database, security and architecture documentation.

This master directive is self-contained. Missing historical prompt files must not prevent implementation of the requirements explicitly defined here.

### Source reconciliation

Before changing code:

1. Inspect the current working directory.
2. Identify the repository, branch and commit SHA.
3. Inspect staged, unstaged and untracked changes.
4. Preserve existing local corrections.
5. Compare the cumulative source against the latest available GitHub main.
6. Identify newer functionality that must not be overwritten.
7. Reconcile differences without destructive resets.
8. Establish a recoverable local checkpoint.
9. Record the exact implementation baseline.

Do not restart work already completed.

Do not blindly overwrite newer repository files with older ZIP contents.

Do not push, merge or deploy.

---

## 3. NON-NEGOTIABLE BUSINESS AND ARCHITECTURE RULES

KAYARD is an automotive marketplace and technology platform.

Independent providers perform inspections, repairs, maintenance, roadside assistance and other automotive services.

KAYARD does not directly operate garages, inspection businesses, towing fleets or roadside dispatch operations.

Preserve:

- Existing KAYARD architecture.
- Existing account and authentication model.
- Personal Account and Dealer Account business rules.
- Existing provider identities and organization relationships.
- PostgreSQL/Supabase as the authoritative database.
- Existing UUIDs and historical records.
- Existing RBAC and RLS protections.
- Existing payment arrangements.
- Existing notification infrastructure.
- Existing marketplace functionality.
- Existing production data.

Do not:

- Create parallel authentication systems.
- Introduce unnecessary customer account types.
- Create duplicate booking engines.
- Create duplicate inspection reporting systems.
- Create duplicate provider registries.
- Introduce unauthorized payment providers.
- Change unrelated vehicle marketplace functionality.
- Fabricate providers, reviews, prices, availability or inspection findings.
- Automatically verify providers without evidence review.
- Invent technical standards or statutory certifications.
- Weaken security policies.
- Remove or weaken tests to achieve passing results.
- Modify hosted databases.
- Push or merge to GitHub.
- Deploy to production.

Provider verification must represent actual reviewed identity and supporting evidence. It must not be presented as a guarantee of workmanship or vehicle condition.

---

## 4. PERSISTENT EXECUTION AND CONTEXT RECOVERY

Create a master execution directory:

`docs/as-consolidation/`

Maintain the following files continuously:

### EXECUTION-STATE.md

Record:

- Current work package.
- Current implementation stage.
- Completed tasks.
- In-progress tasks.
- Remaining tasks.
- Last verified local checkpoint.
- Exact next action.
- Environment limitations.
- Outstanding decisions.

### DEFECT-REGISTER.md

For every defect, record:

- Unique defect ID.
- Affected phase.
- Severity.
- Root cause.
- Affected files.
- Database implications.
- Proposed correction.
- Actual correction.
- Regression tests.
- Verification evidence.
- Current status.

### TEST-EVIDENCE.md

Record:

- Exact command executed.
- Runtime and dependency versions.
- Test environment.
- Test counts.
- Passed tests.
- Failed tests.
- Skipped tests.
- Failure explanations.
- Evidence locations.

### ACCEPTANCE-MATRIX.md

Maintain individual acceptance results for AS-01 through AS-24, white-label branding and cross-module regression.

### MIGRATION-REGISTER.md

Record:

- Existing migration dependencies.
- New migrations.
- Schema changes.
- Data backfills.
- Constraints and indexes.
- RLS implications.
- Migration rehearsal results.
- Recovery procedures.

Update these files after every meaningful implementation checkpoint.

If the context window becomes limited, save the current state before continuing.

On resumption, read the checkpoint files and inspect the actual working tree. Continue from the exact last verified position without duplicating work.

---

## 5. DEVELOPMENT ENVIRONMENT RESTORATION

Restore the project's actual supported development environment.

Inspect:

- `.nvmrc`
- `package.json`
- Lockfiles.
- Frontend and backend runtime requirements.
- CI workflows.
- Environment templates.
- Database configuration.
- Supabase configuration.
- Redis dependencies.
- Storage configuration.
- Browser test infrastructure.

Use the declared Node.js version and package-manager configuration.

Previous execution reports identified Node.js 22.16.0 where the project required 22.22.2. Verify the current requirement rather than assuming it remains unchanged.

Install dependencies using the appropriate existing lockfiles.

Do not arbitrarily upgrade packages or regenerate lockfiles.

Establish an isolated local PostgreSQL/Supabase-compatible test environment.

Never use the live KAYARD database for destructive tests.

Use controlled test fixtures only in test environments.

Do not embed test providers, prices, reports or bookings into production code.

Run baseline:

- Typecheck.
- Lint.
- Frontend tests.
- Backend tests.
- Database tests.
- Existing validators.
- Production build.
- Browser tests where supported.

Record actual baseline failures before implementation.

---

## 6. COMPLETE SOURCE AUDIT

Inspect the actual source and runtime behavior of all AS-01–AS-24 functionality.

Audit:

- Routes and navigation.
- Customer-facing pages.
- Provider-facing pages.
- Inspector workspace.
- Administrative workspace.
- Shared components.
- Design tokens.
- Authentication and sessions.
- API routes and schemas.
- Backend services.
- Database tables and relationships.
- Migrations.
- Indexes and constraints.
- RLS.
- Storage and evidence access.
- Notifications.
- Payment boundaries.
- Existing integrations.
- Automated tests.
- Responsive layouts.
- Accessibility.

Identify:

- Fully implemented functionality.
- Partially implemented functionality.
- Frontend-only features.
- Backend-only features.
- Broken routes.
- Disconnected buttons.
- Duplicate services.
- Inconsistent business logic.
- Missing persistence.
- Missing validation.
- Unauthorized access.
- Hardcoded production data.
- Invalid status transitions.
- Missing error recovery.
- Incomplete mobile experiences.
- Dead code.
- Missing tests.

Produce a baseline audit, architecture map and dependency map.

Do not treat previous implementation reports as proof that a feature works.

---

# PART A — MANDATORY INHERITED DEFECT CLOSURE

## 7. RESOLVE EXISTING AS-01–AS-08 BLOCKERS FIRST

Before certifying dependent workflows, investigate and resolve every inherited defect.

The following issues were previously identified and must not disappear from the defect register.

### AS-02 vehicle selection

Resolve:

- Missing durable customer-owned selection persistence.
- Refresh and navigation recovery.
- Catalogue and manual-entry compatibility.
- Registration and year validation.
- Cross-customer isolation.
- Compatibility with existing inspection clients and package types.
- Legacy listing-based inspection entry points.

### AS-03 location

Complete:

- County, town and precise service-location validation.
- Estate, street, landmark and optional directions.
- Existing map and coordinate integration.
- Manual location fallback.
- Secure location persistence.
- Private address handling.

### AS-04 scheduling

Resolve:

- Kenya timezone inconsistencies.
- Appointment duration overlaps.
- Provider capacity.
- Staff capacity where supported.
- Concurrent booking attempts.
- Exact-start-only conflict checks.
- Working-hour and package-duration compatibility.
- Stale availability.
- Reservation expiry where reservations are required.
- Booking conflict recovery.
- Excessive calendar API requests.
- Final submission availability revalidation.

Use one authoritative scheduling service.

Implement database-level concurrency safeguards appropriate to the actual capacity model.

A frontend availability check alone is insufficient.

### AS-05 provider selection

Resolve:

- County-only coverage matching.
- Missing exact service-area validation.
- Provider eligibility inconsistencies.
- Unverified provider selection.
- Package incompatibility.
- Staff assignment compatibility.
- Provider switching and stale selections.
- Provider profile navigation.
- Secure selection persistence.
- Provider becoming unavailable during booking.

### AS-06 submission

Resolve:

- The existing submission safety gate.
- Missing customer-owned drafts.
- Missing durable idempotency.
- Missing authoritative coverage validation.
- Missing atomic concurrency protection.
- Duplicate booking creation.
- Lost-response recovery.
- Stale price and package information.
- Incomplete server-side final validation.

Do not simply remove the AS-06 safety gate.

Replace it with a genuinely secure, validated submission workflow only after the underlying integrity defects are resolved.

### AS-07 confirmation

Resolve:

- Authenticated booking retrieval.
- Refresh and direct-link recovery.
- Cross-customer access.
- Notification deep links.
- Booking and payment status separation.
- Incorrect success messages.
- Notification deduplication.

### AS-08 reporting

Resolve:

- Incomplete inspector workspace.
- Provider-owner middleware preventing assigned inspector access.
- Missing atomic report persistence.
- Missing secure photograph uploads.
- Missing authorized evidence retrieval.
- Public evidence exposure.
- Immutable report submission.
- Controlled amendments.
- Quality-review publication rules.
- PDF response contract incompatibility.
- Notification deduplication.
- Customer report access.
- Legacy report privacy inconsistencies.

### Inherited validator failures

Investigate and reconcile:

1. The AS-04 static date-generation assertion that expects the previous browser-local date implementation.
2. The AS-08 PDF-upload contract assertion that expects the previous stored-document response.

Do not delete or weaken these tests.

Update legitimate outdated contracts only when the replacement behavior is explicitly defined and covered by stronger behavioral tests.

Re-run all previously passing regression suites.

---

# PART B — COMPLETE CUSTOMER EXPERIENCE

## 8. AS-01 — AUTO SERVICES HOMEPAGE

Build or consolidate a premium automotive services marketplace homepage.

Include:

- Professional KAYARD introduction.
- Pre-purchase inspection.
- Garage discovery.
- Maintenance and repair service discovery.
- Roadside assistance discovery.
- Genuine provider listings.
- Service explanations.
- Verification information.
- Functional calls to action.
- Clear customer navigation.

Preserve the existing teal brand identity and Kenyan automotive-market context.

Use properly licensed or existing approved imagery.

Clearly distinguish KAYARD's marketplace role from the independent businesses providing services.

Do not advertise unavailable services as operational.

---

## 9. AS-02 — VEHICLE SELECTION

Complete the vehicle-selection workflow.

Support:

- Existing make and model catalogue.
- Manual entry fallback.
- Model year.
- Registration number.
- Optional VIN where supported.
- Additional existing vehicle details.
- Clear validation.
- Vehicle summary.
- Persistent customer-owned selection.

Use actual existing catalogue sources.

Validate on the frontend and backend.

Preserve compatibility with existing inspection entry points.

Do not invent catalogue records.

---

## 10. AS-03 — INSPECTION LOCATION

Support:

- County.
- Town.
- Estate or neighbourhood.
- Street or building.
- Landmark.
- Optional directions.
- Existing map integration.
- Pin adjustment where supported.
- Manual address fallback.
- Valid coordinates.
- Secure location persistence.

Distinguish mobile inspections from workshop inspections.

Validate actual provider coverage.

Do not expose precise customer addresses to unrelated providers or public endpoints.

---

## 11. AS-04 — AUTHORITATIVE SCHEDULING

Implement one authoritative scheduling system using existing architecture.

Support:

- Africa/Nairobi timezone.
- Genuine working hours.
- Provider restrictions.
- Available dates.
- Available appointment intervals.
- Package duration.
- Staff availability where supported.
- Provider capacity.
- Existing booking status rules.
- Conflict detection.
- Concurrent booking protection.
- Availability refresh.
- Safe cancellation and rescheduling.

Availability displayed by the frontend must originate from authoritative backend logic.

Ensure the entire appointment duration fits within working hours.

Prevent overlapping active appointments according to configured capacity.

Use transactional safeguards, locking or appropriate database constraints.

Test simultaneous requests.

If temporary reservations are used, implement:

- Customer ownership.
- Expiry.
- Release.
- Atomic conversion into a booking.
- Conflict handling.

Do not invent availability when provider schedules are missing.

---

## 12. AS-05 — INSPECTOR AND PROVIDER SELECTION

Complete genuine provider discovery.

Support:

- Search.
- Relevant filters.
- Provider profiles.
- Actual verification status.
- Genuine qualifications.
- Actual service capabilities.
- Real reviews and ratings.
- Operating models.
- Service packages.
- Exact service coverage.
- Appointment compatibility.
- Provider switching.

Do not use county matching alone as proof of coverage.

The backend must independently validate:

- Provider status.
- Verification requirements.
- Service capability.
- Package status.
- Location coverage.
- Appointment compatibility.
- Capacity.
- Assigned staff eligibility where applicable.

Preserve valid vehicle and location information when switching providers.

Invalidate incompatible package and appointment selections.

Do not display invented ratings or qualifications.

---

## 13. AS-06 — REVIEW AND SECURE SUBMISSION

Create one professional booking review.

Display:

- Vehicle.
- Inspection location.
- Appointment.
- Provider.
- Inspector where assigned.
- Package.
- Actual configured price.
- Applicable fees.
- Existing payment terms.
- Relevant booking conditions.

Allow direct editing of previous selections.

### Customer-owned drafts

Implement or complete existing draft persistence.

Ensure:

- Authenticated ownership.
- Secure retrieval.
- Expiry where appropriate.
- Refresh recovery.
- Session recovery.
- Safe invalidation of stale selections.
- No cross-customer access.
- No unnecessary sensitive data in browser storage.

### Authoritative submission

The backend must independently revalidate every relevant field.

Never trust client-supplied:

- Customer identity.
- Provider eligibility.
- Price.
- Service coverage.
- Appointment availability.
- Payment status.
- Booking status.

Implement durable idempotency using the existing architecture.

Repeated requests with the same valid idempotency identity must not create duplicate bookings.

Handle lost responses and network retries safely.

Ensure database persistence, booking creation and required audit records are consistent.

Preserve existing payment providers and commercial arrangements.

Do not treat successful payment as automatic provider acceptance unless the existing business rules explicitly establish that relationship.

Reopen the submission gate only after security and integrity tests pass.

---

## 14. AS-07 — GENUINE BOOKING CONFIRMATION

Use the actual backend booking record.

Display:

- Genuine booking reference.
- Actual booking status.
- Vehicle information.
- Location.
- Appointment.
- Provider.
- Assigned inspector where available.
- Package.
- Recorded price.
- Payment status.
- Relevant next steps.

Support:

- Direct reopening.
- Browser refresh.
- Authenticated retrieval.
- Retry.
- Session recovery.
- Customer booking history.
- Appropriate contact actions.

Keep payment, provider acceptance and booking lifecycle statuses distinct.

Do not display success based solely on frontend state.

Prevent reference enumeration and cross-customer retrieval.

---

## 15. AS-08 — COMPLETE INSPECTION REPORT WORKFLOW

Reuse existing inspection tables, report services, checklist definitions, report templates and storage architecture.

### Inspector workspace

Allow authenticated inspectors to access only their authorized assignments.

Display:

- Booking reference.
- Vehicle details.
- Inspection location.
- Appointment.
- Existing inspection status.
- Existing report progress.

Reconcile assigned-inspector permissions with provider organization permissions.

Do not grant ordinary inspectors unrestricted provider-owner access.

### Inspection findings

Use the existing supported checklist categories.

Where present, retain:

- Engine.
- Transmission.
- Suspension and steering.
- Brakes.
- Electrical systems.
- Interior.
- Exterior.
- Body structure.
- Paint and finish.
- Tyres and wheels.
- Undercarriage.
- Road test.

For each applicable item, support:

- Actual assessment.
- Inspector observations.
- Condition.
- Supporting photographs.
- Not-applicable status.
- Not-inspected status.
- Further assessment recommendations.

Never automatically mark incomplete checks as passed.

Preserve zero scores as genuine recorded scores.

Distinguish missing assessments from recorded zero values.

### Private evidence

Complete secure evidence upload and retrieval.

Enforce:

- Allowed file types.
- File size restrictions.
- File-content validation.
- Authorized booking and report association.
- Private storage.
- Tenant isolation.
- Short-lived authorized access where appropriate.
- Evidence captions.
- Finding associations.
- Removal or replacement before submission.
- Upload failure recovery.
- Orphan-file cleanup.

Do not accept arbitrary external URLs as verified private evidence.

Reconcile previously exposed evidence URLs and legacy report paths.

### Report submission

Require:

- Explicit inspector submission.
- Authorized assignment.
- Eligible booking status.
- Complete required sections.
- Valid findings.
- Required evidence where applicable.
- Duplicate prevention.

Persist report, checklist, version and required audit records atomically.

Do not leave partially submitted reports after failures.

Submitted reports must be protected from silent modification.

Implement controlled amendments using existing versioning architecture where possible.

Preserve previous versions and record amendment reasons, actor and timestamp.

Reconcile quality-assurance approval and customer publication rules.

### Customer report access

Only the authorized customer may retrieve their report.

Display:

- Vehicle identification.
- Booking and report references.
- Actual inspector information.
- Inspection date and location.
- Recorded findings.
- Inspector comments.
- Authorized photographs.
- Not-inspected items.
- Recommendations.
- Submission date.
- Revision history where supported.

Do not expose private internal notes.

### PDF and printable reports

Reuse the existing report generator.

Resolve the current binary PDF response versus JSON client contract incompatibility.

Ensure:

- Authorized document retrieval.
- Correct response headers.
- Secure caching.
- Genuine vehicle information.
- Actual inspector identity.
- Recorded findings.
- Supporting photographs where authorized.
- Submission and revision information.
- Professional pagination.
- Character encoding.
- KAYARD attribution.
- Approved provider branding.
- Appropriate limitations.

Do not truncate findings silently.

Do not invent signatures, certificates, accreditation or statutory standards.

The report is an independent inspection assessment, not automatically a roadworthiness certificate or mechanical guarantee.

---

## 16. AS-09 — GARAGE DISCOVERY

Complete genuine garage discovery.

Support:

- Location search.
- Service-category filters.
- Actual service capabilities.
- Genuine verification information.
- Real operating hours where available.
- Genuine ratings and reviews.
- Supported contact actions.
- Relevant map integration where available.

Do not fabricate garages, services, locations or prices.

Reuse the existing provider registry.

---

## 17. AS-10 — GARAGE PROFILES

Complete professional garage profiles.

Display:

- Actual business identity.
- Approved logo and imagery.
- Business description.
- Service capabilities.
- Service locations.
- Operating hours.
- Contact information.
- Verification status.
- Genuine reviews.
- Relevant pricing where configured.
- Supported enquiry or booking actions.

Retain clear Powered by KAYARD attribution.

Do not promise repairs, quotations or appointments that the existing provider workflow cannot support.

---

## 18. AS-11 — ROADSIDE ASSISTANCE DISCOVERY

Complete roadside assistance discovery.

Support genuine provider categories and capabilities, such as towing or other existing configured roadside services.

Display:

- Actual providers.
- Supported service categories.
- Service coverage.
- Business contact details.
- Actual operating availability where supported.
- Relevant request entry points.

KAYARD must not be represented as operating a dispatch fleet.

Do not invent arrival times, tracking, guaranteed response or pricing.

---

## 19. AS-12 — ROADSIDE REQUEST WORKFLOW

Complete supported roadside assistance requests.

Collect:

- Customer identity.
- Vehicle information.
- Incident type.
- Relevant location.
- Contact information.
- Optional supporting details.

Validate provider eligibility and service coverage.

Persist genuine requests.

Provide:

- Actual request reference.
- Actual request status.
- Relevant provider visibility.
- Supported provider response actions.
- Customer request history.
- Clear next steps.

Do not automatically claim provider acceptance or dispatch.

Only implement assignment and response mechanisms supported by the actual business model.

---

## 20. AS-13 — CUSTOMER BOOKING OVERVIEW

Consolidate customer bookings across supported Auto Services workflows.

Include:

- Inspection bookings.
- Garage-related bookings or enquiries where supported.
- Roadside requests.
- Upcoming work.
- Active requests.
- Completed work.
- Cancelled records.
- Relevant notifications.

Use existing authoritative records.

Do not create a second source of truth merely to produce a unified dashboard.

A unified read model may aggregate existing domain records where appropriate.

---

## 21. AS-14 — BOOKING DETAILS AND TRACKING

Provide accurate booking and request details.

Display:

- Genuine reference.
- Service type.
- Provider.
- Vehicle.
- Appointment or request details.
- Recorded status.
- Relevant status timeline.
- Price and payment status where supported.
- Report access.
- Supported contact actions.

Do not fabricate live tracking or provider activity.

Use actual status history.

---

## 22. AS-15 — BOOKING HISTORY AND CUSTOMER ACTIONS

Complete customer history.

Support:

- Search.
- Filtering.
- Pagination.
- Relevant booking details.
- Report retrieval.
- Supported cancellation.
- Supported rescheduling.
- Supported customer feedback.
- Relevant support actions.

Only expose actions permitted by existing business rules and current record status.

Enforce ownership and status transitions on the backend.

---

# PART C — PROVIDER ONBOARDING AND OPERATIONS

## 23. AS-16 — PROVIDER ONBOARDING

Reuse existing provider and account architecture.

Support authorized provider categories:

- Inspection providers.
- Garages.
- Roadside service providers.
- Other existing approved automotive service categories.

Collect genuine:

- Business identity.
- Business contact information.
- Registration information where required.
- Business locations.
- Service categories.
- Service capabilities.
- Service coverage.
- Operating information.

Do not introduce unnecessary account types.

Preserve provider application progress securely.

---

## 24. AS-17 — PROVIDER APPLICATION AND EVIDENCE

Complete provider applications.

Support:

- Relevant business documentation.
- Identity evidence.
- Qualifications.
- Professional credentials.
- Supporting photographs.
- Business logo.
- Service locations.
- Application review.
- Explicit submission.
- Missing-information correction.
- Resubmission where permitted.

Use private document storage.

Prevent unauthorized document retrieval.

Do not automatically approve or verify applicants.

---

## 25. AS-18 — PROVIDER VERIFICATION

Complete the existing application and verification lifecycle.

Use actual supported backend statuses.

Where supported, distinguish:

- Draft.
- Submitted.
- Under review.
- Additional information required.
- Approved.
- Rejected.
- Suspended.
- Inactive.

Ensure:

- Authorized administrative review.
- Verification evidence access.
- Approval and rejection reasons.
- Audit history.
- Resubmission.
- Genuine provider status.
- Correct public visibility.
- Correct operational permissions.

Pending, suspended or ineligible providers must not receive privileges reserved for eligible active providers.

---

## 26. AS-19 — PROVIDER DASHBOARD

Build a professional business operations dashboard.

Display only genuine authorized data:

- Business profile.
- Verification status.
- Active services.
- Incoming requests.
- Assigned bookings.
- Upcoming appointments.
- Completed work.
- Pending reports.
- Operational notifications.
- Actual performance metrics.

Use real backend queries.

Do not invent statistics.

Provide responsive navigation and meaningful operational actions.

---

## 27. AS-20 — PROVIDER SERVICE MANAGEMENT

Allow authorized providers to manage existing supported:

- Service categories.
- Service descriptions.
- Service capabilities.
- Service locations.
- Coverage areas.
- Operating hours.
- Service packages.
- Configured pricing.
- Staff availability.
- Appointment capacity.
- Business availability.

Enforce provider ownership.

Prevent unauthorized service-category escalation.

Reconcile service configuration with customer discovery, scheduling and final submission.

Do not allow a provider to advertise capabilities that require approval without satisfying the applicable rules.

---

## 28. AS-21 — PROVIDER BOOKING OPERATIONS

Complete provider booking and request management.

Allow authorized providers to:

- View relevant incoming requests.
- Review permitted customer and vehicle information.
- Review appointments.
- Accept or reject requests where supported.
- Assign eligible staff.
- Manage appointments.
- Update permitted statuses.
- Review completed work.
- Access relevant customer communications.

Every transition must be validated on the backend.

Prevent cross-provider access.

Do not expose unnecessary customer information.

---

## 29. AS-22 — PROVIDER REPORTS AND PROFESSIONAL OPERATIONS

Complete professional and inspector operational workflows.

Support:

- Staff profiles.
- Existing staff invitations and permissions.
- Inspector qualifications.
- Staff availability.
- Assigned work.
- Inspection execution.
- Report preparation.
- Report submission.
- Controlled amendments.
- Completed-work history.
- Genuine operational reporting.

Reuse existing organization membership and staff authorization.

Ensure ordinary inspectors can access their assignments without gaining unrestricted provider administration.

Operational metrics must originate from actual records.

---

# PART D — KAYARD-POWERED WHITE-LABEL

## 30. CONTROLLED PROVIDER BRANDING

Implement provider white-label branding within the existing provider architecture.

Allow eligible providers to configure:

- Approved business display name.
- Business logo.
- Primary brand colour.
- Secondary brand colour.
- Business description.
- Contact information.
- Approved business imagery.
- Service identity.

Reuse canonical provider information rather than duplicating business identity fields unnecessarily.

### Branding lifecycle

Support:

- Draft.
- Preview.
- Submission for approval where required.
- Approval.
- Rejection.
- Published branding.
- Suspension.
- Safe fallback.
- Change history.

Use existing governance infrastructure where possible.

### Branding presentation

Apply approved branding to supported:

- Provider profile.
- Provider-specific booking experience.
- Provider dashboard.
- Customer booking details.
- Provider communication templates.
- Inspection reports.

Retain clear:

**Powered by KAYARD**

Central marketplace discovery, navigation, account management, security notices and administration remain KAYARD-controlled.

### Technical security

Enforce:

- Provider ownership.
- Tenant-scoped branding.
- Server-side authorization.
- Validated colour values.
- Accessible contrast.
- Secure asset storage.
- Safe image validation.
- No arbitrary CSS injection.
- No executable uploaded content.
- No cross-provider asset leakage.
- No arbitrary client-controlled tenant switching.

Resolve branding from the authorized provider or booking context.

Prevent branding from impersonating KAYARD or misrepresenting verification.

Preserve the branding version associated with historical documents where necessary for audit integrity.

Do not silently alter historical submitted reports when a provider changes branding.

Do not create separate provider deployments or domains unless explicitly authorized.

---

# PART E — ADMINISTRATION AND GOVERNANCE

## 31. AS-23 — KAYARD AUTO SERVICES ADMINISTRATION

Complete the administrative command centre.

Display genuine authorized metrics:

- Total providers.
- Pending applications.
- Approved providers.
- Suspended providers.
- Service categories.
- Inspection bookings.
- Garage-related activity.
- Roadside requests.
- Submitted reports.
- Outstanding administrative tasks.
- Operational alerts.

Provide authorized access to:

- Provider directory.
- Provider profiles.
- Application review.
- Verification evidence.
- Approval and rejection.
- Additional-information requests.
- Suspension and reinstatement.
- Branding review.
- Activity history.

Protect sensitive documents and customer information.

Use actual backend data.

---

## 32. AS-24 — PLATFORM GOVERNANCE

Complete supported administrative governance.

Support:

- Service taxonomy.
- Service-category requirements.
- Provider eligibility rules.
- Marketplace visibility.
- Verification policies.
- Branding governance.
- Existing platform settings.
- Authorized operational oversight.
- Supported disputes and escalations.
- Audit history.

Use the existing Policy Centre and administrative permission architecture where applicable.

Do not create arbitrary administrative powers.

Administrators govern platform policy, verification, security and compliance.

Do not introduce unnecessary interference in legitimate independent provider operations.

All sensitive administrative actions must be permission-controlled and auditable.

---

# PART F — PREMIUM DESIGN CONSOLIDATION

## 33. UNIFIED KAYARD DESIGN SYSTEM

Unify every AS-01–AS-24 screen.

Preserve:

- Deep teal.
- Turquoise.
- White.
- Pale-teal foundations.
- Existing KAYARD logo.
- Existing brand identity.
- Professional automotive marketplace positioning.

Improve:

- Typography.
- Visual hierarchy.
- Spacing.
- Content widths.
- Cards.
- Panels.
- Forms.
- Buttons.
- Tables.
- Navigation.
- Status indicators.
- Icons.
- Image presentation.
- Empty states.
- Loading states.
- Error states.
- Success states.

Avoid:

- Excessive gradients.
- Unnecessary animations.
- Cluttered dashboards.
- Oversized decorative sections.
- Inconsistent cards.
- Marketing layouts inside operational workspaces.
- Unrelated visual identities between modules.

### Shared components

Reuse or consolidate:

- Auto Services navigation.
- Responsive side navigation.
- Journey progress.
- Vehicle summary.
- Location summary.
- Appointment summary.
- Provider cards.
- Verification indicators.
- Service capability indicators.
- Price summaries.
- Booking status.
- Booking timelines.
- Inspection checklists.
- Finding cards.
- Evidence galleries.
- Notifications.
- Search and filters.
- Pagination.
- Forms.
- Confirmation panels.
- Loading and error states.

Do not duplicate equivalent components.

### Responsive and accessible design

Verify:

- Desktop.
- Tablet.
- Mobile.
- Light theme.
- Dark theme.

Ensure:

- No horizontal overflow.
- Readable text.
- Appropriate contrast.
- Keyboard accessibility.
- Accessible form labels.
- Visible focus indicators.
- Touch-friendly controls.
- Responsive images.
- Correct modal behavior.
- Consistent navigation.

Provider branding must remain compatible with accessibility and platform-controlled notices.

---

# PART G — BACKEND, DATABASE AND SECURITY

## 34. AUTHORITATIVE BACKEND CONSOLIDATION

Trace every visible feature through its actual implementation.

Create an inventory of:

- Frontend route.
- Component.
- API client.
- API endpoint.
- Authentication middleware.
- Authorization rules.
- Request schema.
- Business service.
- Database tables.
- Storage operations.
- Response contract.
- Error handling.
- Tests.

Correct mismatched contracts.

Remove duplicate implementations only after confirming they are unnecessary and no supported workflow depends on them.

Use consistent server-side validation.

Prevent unauthorized mass assignment.

Do not accept browser-supplied ownership identifiers as authoritative.

Implement reliable transaction boundaries for multi-record operations.

Preserve existing domain boundaries while eliminating duplicate sources of truth.

---

## 35. DATABASE RECONCILIATION

Audit existing PostgreSQL/Supabase schema.

Review:

- Tables.
- Relationships.
- Foreign keys.
- UUIDs.
- Unique constraints.
- Indexes.
- Check constraints.
- Functions.
- Triggers.
- RPC operations.
- Status values.
- RLS policies.
- Grants.
- Storage policies.
- Audit records.

Only introduce necessary migrations.

Migrations must:

- Preserve existing records.
- Respect existing schema dependencies.
- Handle existing data safely.
- Avoid destructive assumptions.
- Include appropriate indexes.
- Enforce required integrity.
- Include appropriate RLS.
- Be tested against an isolated database.

Where existing data violates a proposed constraint, document the conflict and provide a safe reconciliation strategy.

Do not silently delete historical records.

Rehearse migrations against:

1. A clean isolated database.
2. A representative upgraded schema where available.

Verify migration ordering and compatibility.

Document backup and recovery requirements.

Do not execute hosted production migrations.

---

## 36. SECURITY AND TENANT ISOLATION

Audit every customer, provider, inspector and administrative boundary.

Test:

- Customer accessing another customer's bookings.
- Customer accessing another customer's reports.
- Customer editing inspector findings.
- Provider accessing another provider's records.
- Inspector accessing unassigned work.
- Inspector modifying submitted reports.
- Unauthorized provider verification changes.
- Unauthorized branding changes.
- Unauthorized administrative operations.
- Forged ownership identifiers.
- Unauthorized status transitions.
- Public access to private evidence.
- Exposure of private customer addresses.
- Duplicate booking submissions.
- Cross-tenant storage access.

Verify:

- Authentication.
- Session handling.
- API authorization.
- RLS.
- Database permissions.
- Storage authorization.
- Role boundaries.
- Input validation.
- Audit history.
- Sensitive information handling.
- Error-response privacy.

Test both authorized success and unauthorized rejection.

Do not rely on frontend permissions.

Do not weaken RLS to make backend operations succeed.

Where privileged backend credentials are used, independently enforce the relevant ownership and authorization boundaries.

---

## 37. NOTIFICATIONS AND COMMUNICATION

Reuse existing notification infrastructure.

Integrate genuine backend events for:

- Provider application submission.
- Additional information requested.
- Application approval or rejection.
- New booking request.
- Provider response.
- Appointment updates.
- Booking status changes.
- Inspection report submission.
- Inspection report publication.
- Relevant customer communications.

Ensure:

- Correct recipient.
- Correct event.
- Correct content.
- Correct deep link.
- Duplicate prevention.
- Delivery status where supported.
- Failure recovery.
- Secure message content.

Notifications must follow committed business events.

Notification failure must not silently corrupt the underlying booking or report operation.

Use existing reliable event or outbox architecture where available.

Do not introduce unconfigured notification providers.

Do not claim SMS or email delivery without actual confirmation.

---

## 38. PAYMENT AND COMMERCIAL BOUNDARIES

Preserve existing payment architecture.

Audit Auto Services payment-related integrations without introducing new commercial arrangements.

Ensure:

- Server-authoritative pricing.
- Correct currency.
- Existing payment terms.
- Correct payment status.
- Duplicate-payment protection.
- Existing callback and webhook validation.
- Correct booking association.
- Retry safety.
- Existing refund or cancellation rules where supported.

Do not mark a booking paid based on a browser response alone.

Do not mark a provider as having accepted a booking solely because payment succeeded.

Do not introduce new commissions, subscriptions, escrow arrangements or payment providers without authorization.

Use configured test environments for payment testing.

Never initiate real customer charges during certification.

---

# PART H — COMPLETE TESTING AND CERTIFICATION

## 39. CUSTOMER INSPECTION END-TO-END JOURNEY

Test the complete workflow:

1. Open Auto Services.
2. Select a vehicle.
3. Enter inspection location.
4. Retrieve genuine available appointments.
5. Select an eligible provider.
6. Select a compatible package.
7. Review the booking.
8. Submit the booking.
9. Verify database persistence.
10. Retrieve the genuine confirmation.
11. Reopen the booking after refresh.
12. Access it through the authorized provider workspace.
13. Assign an eligible inspector.
14. Open the assigned inspection.
15. Complete actual test-fixture findings.
16. Upload authorized test evidence.
17. Submit the report.
18. Verify atomic persistence.
19. Verify customer publication rules.
20. Retrieve the report as the authorized customer.
21. Retrieve the authorized PDF.
22. Verify notification events.
23. Verify unauthorized access is rejected.

Do not simulate successful backend persistence in the end-to-end certification.

Use controlled test data in the isolated environment.

---

## 40. OTHER END-TO-END JOURNEYS

### Garage journey

AS-09 → AS-10.

Verify genuine discovery, service capability, profile information and supported interactions.

### Roadside journey

AS-11 → AS-12.

Verify eligible provider discovery, request persistence, reference retrieval, actual status and authorized provider visibility.

### Customer booking management

AS-13 → AS-15.

Verify ownership, history, details, status, report access and permitted actions.

### Provider onboarding

AS-16 → AS-18.

Verify application creation, document upload, submission, administrative review, approval or rejection and correct operational permissions.

### Provider operations

AS-19 → AS-22.

Verify service configuration, provider dashboard, incoming requests, staff assignment, booking management and report operations.

### White-label

Verify branding configuration, preview, approval, publication, fallback, tenant isolation, historical report integrity and accessibility.

### Administration

AS-23 → AS-24.

Verify administrative access, provider governance, verification, branding approval, policy controls and audit history.

---

## 41. MANDATORY NEGATIVE AND FAILURE TESTS

Test:

- Invalid vehicle information.
- Invalid registration.
- Invalid location.
- Invalid coordinates.
- Missing required fields.
- Provider outside service coverage.
- Provider becoming unavailable.
- Incompatible package.
- Appointment overlap.
- Concurrent booking requests.
- Expired reservation.
- Expired draft.
- Duplicate submission.
- Lost submission response.
- Stale price.
- Payment failure.
- Unauthorized customer.
- Unauthorized provider.
- Unauthorized inspector.
- Cross-tenant access.
- Failed upload.
- Invalid file type.
- Oversized evidence.
- Partial report persistence failure.
- Duplicate report submission.
- Unauthorized report amendment.
- Notification failure.
- Duplicate notification.
- Invalid branding.
- Cross-provider branding.
- Network failure.
- Session expiry.
- Browser refresh.
- Direct-link reopening.
- Mobile navigation.
- Dark-theme consistency.

For concurrent operations, execute genuinely concurrent requests against the isolated database.

Do not certify concurrency protection using sequential mocked calls alone.

---

## 42. AUTOMATED REGRESSION AND BUILD

Run the project's actual supported commands for:

- TypeScript typecheck.
- Lint.
- Frontend unit tests.
- Backend unit tests.
- Backend integration tests.
- Database behavioral tests.
- RLS tests.
- API contract tests.
- Security regression tests.
- Existing validators.
- Browser end-to-end tests.
- Production frontend build.
- Production backend build or startup validation.

Use the declared runtime and existing lockfiles.

Record actual counts and failures.

Fix regressions introduced by implementation.

Investigate inherited failures.

Do not report a test as passed when it was skipped, unavailable or not executed.

A successful production build is not proof that business workflows are secure or complete.

---

## 43. VISUAL AND FUNCTIONAL QUALITY ASSURANCE

Inspect every AS-01–AS-24 route using the running application.

Verify:

- Navigation.
- Correct content.
- Design consistency.
- Responsive layout.
- Typography.
- Colour.
- Contrast.
- Cards.
- Tables.
- Forms.
- Status indicators.
- Images.
- Modals.
- Loading states.
- Empty states.
- Error states.
- Success states.
- Working buttons.
- Working filters.
- Working search.
- Pagination.
- Backend actions.
- Permissions.
- Light and dark themes.
- White-label presentation.

Capture representative screenshots where browser tooling is available.

Document unresolved visual defects.

Do not describe proposed designs as implemented screenshots.

---

# PART I — CONTROLLED EXECUTION SEQUENCE

## 44. WORK PACKAGES

Execute in the following order.

### WP-01 — Baseline and environment

- Preserve source.
- Reconcile current main.
- Restore dependencies.
- Establish isolated database.
- Run baseline tests.
- Complete architecture and defect audit.

### WP-02 — Critical database and scheduling integrity

- AS-02 and AS-03 persistence.
- AS-04 duration overlaps.
- Capacity.
- Concurrency.
- Availability.
- Necessary migrations.

### WP-03 — Provider eligibility and booking submission

- AS-05 exact coverage.
- Package compatibility.
- Customer-owned drafts.
- AS-06 authoritative validation.
- Idempotency.
- Payment boundaries.
- Safe submission gate reopening.

### WP-04 — Confirmation and inspection reporting

- AS-07 confirmation.
- Inspector authorization.
- AS-08 workspace.
- Atomic reporting.
- Private evidence.
- Amendments.
- PDF.
- Notifications.

### WP-05 — Inspection journey certification

- Complete AS-01–AS-08 integration.
- Resolve inherited validator failures.
- Run customer and inspector end-to-end tests.
- Verify security and database integrity.

### WP-06 — Garage and roadside services

- AS-09–AS-12.
- Discovery.
- Profiles.
- Supported requests.
- Provider-side integration.

### WP-07 — Unified customer bookings

- AS-13–AS-15.
- Booking overview.
- Details.
- History.
- Permitted actions.

### WP-08 — Provider onboarding and verification

- AS-16–AS-18.
- Applications.
- Private evidence.
- Administrative review.
- Eligibility.

### WP-09 — Provider operations

- AS-19–AS-22.
- Dashboard.
- Services.
- Staff.
- Scheduling.
- Booking operations.
- Reports.

### WP-10 — Provider white-label

- Branding settings.
- Preview.
- Approval.
- Publication.
- Tenant isolation.
- Branded reports.
- Safe fallback.

### WP-11 — Administration and governance

- AS-23–AS-24.
- Administrative dashboard.
- Provider governance.
- Branding governance.
- Policy controls.
- Audit history.

### WP-12 — Premium design unification

- Consolidate shared design components throughout implementation.
- Complete final visual consistency.
- Responsive layouts.
- Accessibility.
- Light and dark themes.

### WP-13 — Full-platform certification

- Database migration rehearsal.
- Complete regression.
- Security testing.
- End-to-end testing.
- Browser QA.
- Production build.
- Final documentation.
- Corrected project packaging.

### Work-package completion rules

After each package:

1. Inspect affected source.
2. Implement the corrections.
3. Run relevant tests.
4. Verify database implications.
5. Verify security.
6. Correct regressions.
7. Update the defect register.
8. Update test evidence.
9. Update the acceptance matrix.
10. Save a recoverable local checkpoint.
11. Continue to the next eligible package.

If a package is blocked, document the exact dependency and continue with independent work where safe.

Do not bypass a critical dependency to falsely certify a later package.

---

# PART J — FINAL DELIVERABLES

## 45. REQUIRED DOCUMENTATION

Create or update:

1. KAYARD_AUTO_SERVICES_BASELINE_AUDIT.md
2. KAYARD_AUTO_SERVICES_ARCHITECTURE_MAP.md
3. KAYARD_AUTO_SERVICES_DESIGN_CONSOLIDATION.md
4. KAYARD_CUSTOMER_WORKFLOWS_REPORT.md
5. KAYARD_PROVIDER_WORKFLOWS_REPORT.md
6. KAYARD_INSPECTION_INTEGRITY_REPORT.md
7. KAYARD_WHITE_LABEL_IMPLEMENTATION_REPORT.md
8. KAYARD_ADMINISTRATION_REPORT.md
9. KAYARD_DATABASE_MIGRATION_REPORT.md
10. KAYARD_SECURITY_AND_DATA_INTEGRITY_REPORT.md
11. KAYARD_END_TO_END_TEST_REPORT.md
12. KAYARD_VISUAL_QA_REPORT.md
13. KAYARD_PRODUCTION_BUILD_REPORT.md
14. KAYARD_AUTO_SERVICES_FINAL_ACCEPTANCE_REPORT.md
15. EXECUTION-STATE.md
16. DEFECT-REGISTER.md
17. TEST-EVIDENCE.md
18. ACCEPTANCE-MATRIX.md
19. MIGRATION-REGISTER.md

Reports must describe actual implementation and evidence rather than proposed functionality.

---

## 46. COMPLETE ACCEPTANCE MATRIX

Provide individual results for:

| Phase | Feature area |
|---|---|
| AS-01 | Auto Services homepage |
| AS-02 | Vehicle selection |
| AS-03 | Inspection location |
| AS-04 | Scheduling |
| AS-05 | Inspector selection |
| AS-06 | Review and submit |
| AS-07 | Booking confirmation |
| AS-08 | Inspection report |
| AS-09 | Garage discovery |
| AS-10 | Garage profiles |
| AS-11 | Roadside discovery |
| AS-12 | Roadside requests |
| AS-13 | Customer booking overview |
| AS-14 | Booking details and tracking |
| AS-15 | Booking history and actions |
| AS-16 | Provider onboarding |
| AS-17 | Provider application |
| AS-18 | Provider verification |
| AS-19 | Provider dashboard |
| AS-20 | Provider service management |
| AS-21 | Provider booking operations |
| AS-22 | Provider reports and operations |
| AS-23 | KAYARD administration |
| AS-24 | Administrative governance |

For every phase, record:

- Frontend implementation.
- Backend implementation.
- Database integration.
- Authentication.
- Authorization.
- Security.
- Automated tests.
- End-to-end tests.
- Responsive verification.
- Outstanding defects.
- Final verdict.

Provide a separate white-label acceptance matrix.

Provide a separate cross-module regression report.

---

## 47. CERTIFICATION RULES

Use only the following verdicts.

### CERTIFIED

- Required functionality implemented.
- Backend integration verified.
- Database persistence verified.
- Authorization verified.
- Relevant security tests passed.
- Relevant automated tests passed.
- Actual user workflow verified.
- No unresolved critical defects.

### PARTIALLY IMPLEMENTED

- Some required functionality implemented.
- One or more integrations or acceptance requirements remain incomplete.
- Known limitations documented.

### NOT CERTIFIED

- Core functionality broken.
- Security inadequate.
- Backend integration missing.
- Critical workflow cannot be completed.
- Required acceptance tests failed.

### BLOCKED

- Implementation or verification cannot proceed because a genuine external dependency, configuration, service or authorization is unavailable.

Distinguish:

- Implemented.
- Unit tested.
- Integration tested.
- Database tested.
- Security tested.
- End-to-end tested.
- Visually verified.
- Production verified.

Do not claim production verification when only a local environment was tested.

---

## 48. FINAL PROJECT PACKAGING

Produce one complete corrected project archive:

`KAYARD-AUTO-SERVICES-AS-01-AS-24-FINAL.zip`

If critical requirements remain unresolved, use an accurate name such as:

`KAYARD-AUTO-SERVICES-AS-01-AS-24-PARTIAL.zip`

Include:

- Complete frontend source.
- Complete backend source.
- Required assets.
- Existing lockfiles.
- Database migrations.
- Automated tests.
- Validators.
- Configuration templates.
- Implementation reports.
- Master execution prompt.
- Execution checkpoints.
- Defect register.
- Test evidence.
- Acceptance matrix.
- Migration instructions.
- Local startup instructions.
- Remaining blocker documentation.

Exclude:

- node_modules.
- Live credentials.
- Private keys.
- Production secrets.
- Sensitive customer data.
- Private production evidence.
- Unnecessary temporary files.
- Unnecessary build caches.

Verify archive integrity.

Record the archive checksum.

Confirm the archive contains the actual final working source, not an older baseline.

Provide the final local Git status, changed-file inventory and relevant commit checkpoints.

Do not push the project.

---

## 49. FINAL RESPONSE REQUIREMENTS

At completion, provide:

1. Executive summary.
2. Baseline findings.
3. Implemented corrections.
4. AS-01–AS-24 completion results.
5. White-label implementation results.
6. Database and migration results.
7. Security and authorization results.
8. Actual automated test counts.
9. End-to-end workflow results.
10. Visual QA results.
11. Production build results.
12. Remaining defects.
13. External blockers.
14. Final acceptance matrix.
15. Corrected project ZIP location.
16. Final certification verdict.
17. Recommended release steps requiring separate authorization.

Do not hide incomplete functionality.

Do not present static checks as full runtime certification.

Do not report an entire phase complete merely because its screen exists.

---

## 50. FINAL EXECUTION COMMAND

Begin immediately.

Inspect the current working project and existing corrections before changing anything.

Do not restart completed work.

Prioritize the inherited AS-04, AS-05, AS-06, AS-07 and AS-08 defects.

Complete the inspection journey before certifying dependent customer and provider workflows.

Continue through AS-09–AS-24, controlled provider white-label branding, administrative governance, premium design consolidation and final certification.

Use the existing KAYARD architecture.

Resolve all achievable defects.

Maintain persistent checkpoints.

Do not stop after producing another audit or plan.

Do not push, merge, deploy or modify hosted databases.

Deliver one coherent, secure, professional and fully integrated KAYARD Auto Services platform, supported by actual implementation and reproducible certification evidence.

**END OF MASTER DIRECTIVE**
