# KAYARD AS-01–AS-08 — MASTER CONSOLIDATION
## Premium design unification, full-stack integration and end-to-end certification

### MISSION

Consolidate the complete KAYARD Auto Services pre-purchase inspection journey, AS-01 through AS-08, into one premium, professional, fully integrated product.

The result must feel like a single coherent KAYARD platform, not eight independently developed screens.

Every feature must work from frontend to backend, database, authentication, permissions, notifications and reporting.

Also implement a controlled provider white-label system that allows independent inspection businesses to use their own approved branding while operating within the KAYARD platform.

This is an implementation and quality-assurance assignment, not just a visual redesign.

---

# PART 1 — BASELINE AUDIT

Before changing anything, inspect the complete project.

Review all existing AS-01–AS-08 implementation, including:

- Landing page and service discovery.
- Vehicle selection.
- Inspection location.
- Scheduling and availability.
- Provider discovery and selection.
- Review and submission.
- Booking confirmation.
- Inspection reporting.
- Provider portal and profile.
- Customer booking history.
- Backend APIs and services.
- Database tables, migrations, indexes and constraints.
- Authentication and account permissions.
- RLS and storage policies.
- Notifications.
- Existing design tokens and theme configuration.
- Existing automated tests and validators.

Inspect the actual implementation, not only documentation.

Create a baseline report showing:

1. What works.
2. What is partially implemented.
3. What is frontend-only.
4. What has no backend integration.
5. What is insecure or incorrectly authorized.
6. What is duplicated.
7. What is broken.
8. What cannot be verified.
9. What requires database changes.
10. What must be preserved.

Explicitly reconcile the previously reported AS-04 and AS-05 defects.

Do not assume any phase is certified because a screen exists or a previous report says it was implemented.

---

# PART 2 — UNIFIED KAYARD DESIGN SYSTEM

Create one coherent visual language across AS-01–AS-08.

### Brand identity

Preserve KAYARD's established:
- Deep teal and turquoise.
- White and pale-teal foundations.
- Existing brand identity.
- Professional automotive marketplace positioning.

Do not arbitrarily replace the brand colours or redesign unrelated KAYARD modules.

### Visual quality

Upgrade the entire inspection experience to a premium international standard.

Apply consistently:
- Professional typography.
- Clear visual hierarchy.
- Refined spacing.
- Consistent content widths.
- Modern cards and panels.
- Clean form controls.
- Consistent iconography.
- Restrained shadows and borders.
- High-quality vehicle and service imagery.
- Professional empty, loading, success and error states.
- Accessible contrast and readable text.

Avoid:
- Excessive gradients.
- Oversized decorative sections.
- Inconsistent card styles.
- Unnecessary animations.
- Cluttered dashboards.
- Marketing-style layouts inside operational workflows.
- Different design languages between individual phases.

### Shared components

Create or consolidate reusable components for:
- Inspection journey progress.
- Vehicle summary.
- Location summary.
- Appointment summary.
- Inspector/provider card.
- Verification indicators.
- Price summary.
- Booking status.
- Evidence gallery.
- Inspection finding cards.
- Loading and error states.
- Confirmation panels.
- Responsive navigation.

Do not create duplicates if equivalent components already exist.

### Responsive design

Certify:
- Desktop.
- Tablet.
- Mobile.

The customer journey must remain intuitive on small screens.

Support existing light and dark themes consistently if the application supports both.

---

# PART 3 — CUSTOMER JOURNEY CONSOLIDATION

Unify all eight stages.

### AS-01 — Auto Services homepage

Provide a premium service discovery experience.

Ensure:
- Clear pre-purchase inspection entry point.
- Accurate service descriptions.
- Genuine provider discovery.
- Clear explanation of KAYARD's role.
- Responsive navigation.
- Functional calls to action.
- No misleading claims about KAYARD directly performing inspections.

### AS-02 — Vehicle selection

Ensure:
- Genuine vehicle data.
- Existing make/model catalogue integration.
- Valid year and registration handling.
- Supported manual entry where applicable.
- Clear validation.
- Persistent vehicle selection.
- Correct customer ownership.

### AS-03 — Inspection location

Ensure:
- Accurate address and location collection.
- Existing map integration where supported.
- Pin selection and adjustment where available.
- Manual location fallback.
- Correct handling of coordinates.
- Secure storage.
- No unnecessary public exposure of customer addresses.

### AS-04 — Scheduling

Resolve inherited scheduling defects.

Ensure:
- Kenya timezone consistency.
- Genuine provider-specific availability.
- Valid appointment intervals.
- Working hours and provider restrictions.
- Capacity checks.
- Appointment duration and overlapping booking protection.
- Concurrent booking protection.
- Refresh and conflict recovery.
- Correct availability revalidation before submission.

Use one authoritative scheduling implementation.

Do not create a second scheduling engine.

### AS-05 — Inspector selection

Ensure:
- Genuine provider discovery.
- Search and filtering.
- Complete provider profile navigation.
- Genuine reviews and ratings.
- Actual verification status.
- Service capability checks.
- Exact service-area validation.
- Available appointment compatibility.
- Provider switching without losing valid customer information.
- Correct invalidation of incompatible packages and appointments.
- Secure provider-selection persistence.

County matching alone must not establish service coverage.

### AS-06 — Review and submit

Create one accurate review of:
- Vehicle.
- Location.
- Appointment.
- Inspector.
- Package.
- Actual configured price.
- Relevant booking terms.

Validate everything on the backend before submission.

Prevent duplicate and concurrent submissions.

Never trust client-supplied price, provider eligibility or appointment availability.

### AS-07 — Confirmation

Use the genuine backend booking record.

Display:
- Actual booking reference.
- Actual booking status.
- Vehicle.
- Location.
- Appointment.
- Inspector.
- Package and price where available.
- Relevant next steps.

Support page refresh and direct reopening.

Do not display false success states.

### AS-08 — Inspection report

Complete the inspector and customer report workflows.

Ensure:
- Authorized inspector access.
- Structured inspection findings.
- Actual inspection observations.
- Supporting photographs.
- Clear incomplete/not-inspected indicators.
- Secure evidence storage.
- Explicit report submission.
- Protected report history and revisions.
- Customer-owned report access.
- Professional printable/downloadable report where supported.

Never invent findings, measurements, certificates or technical standards.

---

# PART 4 — KAYARD-POWERED PROVIDER WHITE-LABEL

Implement a controlled white-label architecture within the existing provider system.

### Provider identity settings

Allow eligible providers to configure:
- Business name.
- Business logo.
- Approved primary and secondary brand colours.
- Business description.
- Contact information.
- Service locations.
- Approved business imagery.

Validate uploaded assets and brand colour choices.

### Branding rules

KAYARD remains the underlying marketplace and platform.

Provider branding must not:
- Remove or impersonate KAYARD identity.
- Misrepresent KAYARD verification.
- Create a separate platform identity.
- Override security or platform notices.
- Mislead customers about who performs the inspection.

Use a consistent endorsement such as:

"Powered by KAYARD"

Where the customer enters a provider-specific experience, display the provider's approved identity while retaining clear KAYARD platform attribution.

### White-label scope

Apply provider branding to supported:
- Provider profile.
- Provider-specific booking experience.
- Provider dashboard.
- Customer-facing provider booking details.
- Provider-generated inspection report presentation.

The KAYARD marketplace, central discovery, platform navigation, security controls and platform administration remain governed by KAYARD.

### Branding administration

Implement platform-controlled approval and management.

Support:
- Default KAYARD branding.
- Provider branding configuration.
- Logo and colour validation.
- Preview before publishing.
- Approval or rejection where required.
- Safe fallback to KAYARD defaults.
- Audit history for branding changes.

### Technical requirements

Use the existing provider identity and database architecture.

Provider branding must be tenant-scoped and securely resolved from the authenticated provider or authorized booking context.

Never trust arbitrary client-supplied provider IDs or branding values.

Prevent cross-provider branding and data leakage.

Do not create a separate customer account type.

---

# PART 5 — FULL-STACK INTEGRATION

Audit every visible feature and trace it through its actual implementation.

For each workflow verify:

Frontend → API → Authentication → Authorization → Business logic → Database → Response → Frontend state.

Check:
- Correct API request and response contracts.
- Correct data validation.
- Correct ownership.
- Correct error handling.
- Correct loading and retry states.
- Correct persistence.
- Correct database constraints.
- Correct status transitions.
- Correct audit records.
- Correct notifications where configured.

Identify buttons and controls that are decorative, disconnected, simulated or frontend-only.

Every advertised action must perform its intended operation.

Do not use hardcoded demonstration data in production workflows.

Do not fabricate provider availability, ratings, reviews, prices, bookings, report findings or notification delivery.

---

# PART 6 — SECURITY AND DATA INTEGRITY

Preserve existing authentication and account architecture.

Audit:
- RLS.
- API authorization.
- Customer ownership.
- Provider ownership.
- Inspector assignment permissions.
- Admin privileges.
- Storage policies.
- Private booking information.
- Location privacy.
- Report access.
- Provider branding isolation.

Test unauthorized access and cross-customer/cross-provider access.

Review database constraints and concurrent operations.

Only introduce necessary migrations.

Do not weaken existing security policies to make frontend functionality work.

Do not introduce new payment providers, commercial arrangements, dispatch services or customer account types.

KAYARD remains the marketplace and platform; independent providers perform the inspections.

---

# PART 7 — NOTIFICATIONS AND CUSTOMER COMMUNICATION

Audit existing notification services.

Where already supported, ensure genuine booking and report events trigger the correct messages.

Test:
- Booking submission.
- Booking status updates.
- Inspection report availability.
- Notification deduplication.
- Delivery failures.
- Correct customer recipient.

Do not claim an email or SMS was delivered unless the service confirms it.

Do not introduce an unconfigured notification provider.

---

# PART 8 — AUTOMATED AND MANUAL TESTING

Build a comprehensive end-to-end test matrix covering the complete AS-01–AS-08 journey.

Test a real workflow using the project's supported test environment:

1. Discover Auto Services.
2. Select a vehicle.
3. Enter inspection location.
4. Retrieve available appointments.
5. Select an eligible inspector.
6. Review the complete booking.
7. Submit the request.
8. Retrieve the genuine booking confirmation.
9. Assign or access the inspection through the authorized provider workflow.
10. Complete the inspection report.
11. Submit the report.
12. Retrieve it through the authorized customer's account.

Also test:
- Invalid input.
- Provider becoming unavailable.
- Appointment conflict.
- Concurrent booking attempts.
- Duplicate submission.
- Unauthorized customer.
- Unauthorized inspector.
- Cross-provider access.
- Failed uploads.
- Network failures.
- Expired drafts.
- Refresh and recovery.
- Invalid branding configuration.
- Provider branding isolation.

Run:
- TypeScript typecheck.
- Lint.
- Existing unit tests.
- Integration tests.
- End-to-end tests.
- Existing project validators.
- Production build.

Use the project's declared runtime and lockfile.

Do not remove or weaken existing tests to achieve a green report.

If dependencies or environment configuration prevent testing, report that accurately. Do not claim tests passed when they were not executed.

---

# PART 9 — VISUAL QUALITY ASSURANCE

Inspect every AS-01–AS-08 screen.

Check:
- Consistent colours.
- Typography.
- Spacing.
- Card alignment.
- Form layout.
- Navigation.
- Status indicators.
- Buttons.
- Image presentation.
- Responsive breakpoints.
- Light/dark theme consistency.
- Provider white-label presentation.
- Accessibility and readability.

Capture and document any remaining visual defects.

The complete experience must feel like one premium KAYARD product.

---

# PART 10 — FINAL ACCEPTANCE AND REPORT

Deliver:

1. Baseline audit report.
2. Consolidated design system.
3. AS-01–AS-08 feature audit.
4. Frontend integration report.
5. Backend integration report.
6. Database and migration report.
7. Security and authorization report.
8. Provider white-label implementation report.
9. End-to-end test results.
10. Visual QA report.
11. Production build result.
12. Outstanding defects and blockers.
13. Files changed.
14. Recommended next actions.

Provide a phase-by-phase acceptance matrix:

| Phase | Frontend | Backend | Security | Tests | Final status |
| AS-01 | Verified result | Verified result | Verified result | Verified result | Verdict |
| AS-02 | Verified result | Verified result | Verified result | Verified result | Verdict |
| AS-03 | Verified result | Verified result | Verified result | Verified result | Verdict |
| AS-04 | Verified result | Verified result | Verified result | Verified result | Verdict |
| AS-05 | Verified result | Verified result | Verified result | Verified result | Verdict |
| AS-06 | Verified result | Verified result | Verified result | Verified result | Verdict |
| AS-07 | Verified result | Verified result | Verified result | Verified result | Verdict |
| AS-08 | Verified result | Verified result | Verified result | Verified result | Verdict |

Use only actual test and runtime results.

A phase must not be certified merely because its frontend is implemented.

### FINAL RULES

- Work within the existing KAYARD project.
- Preserve working functionality and architecture.
- Audit before implementation.
- Prefer safe corrections over unnecessary rewrites.
- Do not duplicate existing services or workflows.
- Do not modify unrelated marketplace modules.
- Do not invent data or functionality.
- Do not deploy or modify production databases without authorization.
- Do not push to GitHub.
- Do not claim completion without evidence.

**Final objective: AS-01–AS-08 must operate as one secure, professional, premium KAYARD-powered inspection marketplace with controlled provider white-label support.**