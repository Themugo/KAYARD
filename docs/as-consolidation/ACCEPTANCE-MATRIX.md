# AS-01–AS-24 acceptance matrix

Overall release: **NOT CERTIFIED**. Implemented/partial denotes source only, not runtime verification.

| Phase | Current status | Key remaining acceptance |
|---|---|---|
| AS-01 Homepage | PARTIAL (inherited) | Real routes/auth, theme/breakpoints and design comparison |
| AS-02 Vehicle selection | PARTIAL (inherited) | Actual catalogue/owned draft/refresh, integration |
| AS-03 Location | PARTIAL (new point entry) | Map/address-point consistency, persistence and auth |
| AS-04 Scheduling | PARTIAL (duration & overlap candidate) | PostgreSQL migration, actual concurrency and schedule/browser results |
| AS-05 Inspector selection | PARTIAL (private preflight) | Capability/package/eligibility race, real HTTP and location verification |
| AS-06 Review & submission | BLOCKED (safety gate closed) | Durable customer-owned draft, migration replay, atomic final validation and genuine complete submit |
| AS-07 Confirmation | PARTIAL (inherited) | AS-06 dependency, actual owner/ref and browser refresh |
| AS-08 Inspection report | PARTIAL | Atomic submission, authorized evidence, QA lifecycle, PDF artifact and notification gates |
| AS-09 Garage discovery | NOT STARTED here | Audit and certify existing directory, search/filter data |
| AS-10 Garage profiles | NOT STARTED here | Real profiles, contacts and supported services |
| AS-11 Roadside discovery | NOT STARTED here | Real independent providers, verified coverage |
| AS-12 Roadside requests | NOT STARTED here | Supported request/contact only, no invented dispatch |
| AS-13 Customer bookings overview | NOT STARTED here | Unified owned bookings, genuine status and access |
| AS-14 Booking detail/tracking | NOT STARTED here | All booking types, permissions and status |
| AS-15 History/actions | NOT STARTED here | Supported secure actions, history, actual integrations |
| AS-16 Provider onboarding | NOT STARTED here | Existing customer/provider identity, complete application entry |
| AS-17 Applications and evidence | NOT STARTED here | Private uploads and required evidence |
| AS-18 Verification | NOT STARTED here | Admin approval/evidence review, no fake guarantees |
| AS-19 Provider dashboard | NOT STARTED here | Tenant-scoped operations |
| AS-20 Service management | NOT STARTED here | Genuine package/coverage/availability configuration |
| AS-21 Booking operations | NOT STARTED here | Assignment/status concurrency and tenant authority |
| AS-22 Reports/professional ops | NOT STARTED here | Approved report lifecycle, assignments and revisions |
| AS-23 Admin | NOT STARTED here | Governance review and read-only/platform boundaries |
| AS-24 Platform governance | NOT STARTED here | Auditable policies, permissions and business rules |
| Controlled provider white-label | NOT IMPLEMENTED | Tenant-scoped approval, asset privacy, snapshot and KAYARD attribution |
| Cross-module regression | BLOCKED | Full supported Node/frontend/backend/database+browser verification |

No downstream phase considered certified based on pre-existing screens. No production approval given or implied.
