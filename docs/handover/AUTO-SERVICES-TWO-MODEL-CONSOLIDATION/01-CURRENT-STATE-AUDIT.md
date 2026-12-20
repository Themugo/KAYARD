# 01 — Current-state audit (Auto Services)

Evidence labels: VERIFIED (read in code or executed), NOT VERIFIED. Foundation: working tree = R14 (R13 merged to `main` as #279; the R14 PR was still being integrated by the owner). The "supplied screenshot" referred to in the brief was not attached to this session; the audit is from source.

## Where the third model actually lived
| Place | Finding (VERIFIED) |
|---|---|
| `src/components/onboarding/roles.ts` | Registration list had FIVE entries: Personal, Dealer, Garage / workshop, Inspection company, **Inspector or mechanic** (`professional`). The last is the third Auto Services choice. |
| `src/features/InspectionsView/ProviderApplicationModal.tsx` | Application offered FOUR types: `individual_inspector`, `individual_mechanic`, `garage_business`, `inspection_company`. |
| `src/components/OnboardingFlow.tsx` | A "How do you work? On my own / For a business" step existed only for `professional`. |
| Live endpoint `POST /api/v1/phase22/providers/register` | Accepted ANY `businessType` (schema is `passthrough`) and passed it to RPC `kayard_create_inspection_provider_application`, which stores it as free text. (`providerService.createProvider` is not routed.) |
| DB `inspection_providers.business_type` | `TEXT`, no constraint, no enum. Re-registration overwrote it (`coalesce`), so a verified business could flip type. |
| Hosted DB (read-only SELECT) | `inspection_providers` exists with `business_type`; **0 rows**; `inspection_staff.access_role` absent (org migration not applied). So no live legacy data to migrate on hosted today. |

## Area table
| Area | Current implementation | Problem | Canonical design | Risk |
|---|---|---|---|---|
| Public registration | 5 cards incl. Inspector or mechanic | Third model visible | Personal, Dealer + exactly two business options | Low |
| Business identity | `inspection_providers` is the organisation (one per owner `user_id`) | Type free text, mutable | Constrained to two values; locked once set | Medium (migration) |
| Inspectors | `inspection_staff` rows (two-sided consent, six technical titles) AND an "independent inspector" provider type | Two representations | Staff of an inspection business; a solo inspector is the owner of a one-person inspection business | Medium |
| Mechanics | Staff titles + "independent mechanic" provider type | Same | Staff of a garage business; solo mechanic = owner of a garage business | Medium |
| Garage operations | Service taxonomy of 12 categories; **no repair request, job card, estimate or dispatch** (taxonomy states `requestable:false`) | Discovery only | Capability categories of one business; gaps stated honestly | Info |
| Roadside / recovery | Taxonomy category `roadside_recovery` (not a type) | OK, but not limited by model | Garage-model capability | Low |
| Permissions | Org access roles: `org_admin, operations_manager, branch_manager, inspector, technician, finance, report_reviewer` (+ implicit owner) | No `service_adviser` / `recovery_operator` / `workshop_manager` roles | See gaps (doc 16) | Medium |
| Customer journey | One personal account; only pre-purchase inspection is bookable end to end | Garage/roadside requests unsupported | Unchanged; marked "not yet supported" | Info |
| Data and migrations | Org/branch migration `20261020180000` exists in repo, not on hosted | Hosted drift (R14 doc 08) | New additive migration `20261129140000` | High if applied out of order |
| Discovery | Public eligibility enforced server-side (active + verified + ACTIVE); rows never carry private fields | Items had no model classification | `businessModel` + `businessType` filter | Low |
