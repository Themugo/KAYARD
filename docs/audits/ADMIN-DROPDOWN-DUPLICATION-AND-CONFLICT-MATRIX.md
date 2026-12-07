# Admin Dropdown Duplication and Conflict Matrix (Phase A)
Evidence tags as in the inventory. "Same behaviour" means two controls change the same outcome.

| ID | Finding | Controls involved | Evidence | Severity | Resolution |
|---|---|---|---|---|---|
| C-1 | **Setting says one thing, enforcement does another (publishing).** "Self-onboarding — publish your own inventory after submitting verification" vs gate that refuses all inventory writes until approval. | `dealerOnboardingMode` label; `isDealerSelfServiceRequest` allowlist | SRC `dealerVerification.js:28-45,139-156` | **High** (misleads the owner on the launch question) | Make publishing a separate policy axis (section 4C of the prompt) with an honest per-state description. |
| C-2 | **Stored value contradicts effective value.** Hosted stores `approval_required`; code normalises it to `self_onboarding`. An admin reading the DB, or an old UI, believes approval is required. | dealerOnboardingMode | HOSTED-READ rev 2 + SRC `normalizePolicyValue` | **High** | Decision P-1. Never auto-rewrite hosted. Migration to explicit preset after your approval. |
| C-3 | Three overlapping gates decide who may approve a dealer. | `dealerDecisionAuthority` setting, role middleware, E1 permission registry | SRC | High | One permission `dealer.verification.decide`; the setting becomes a preset that seeds it. |
| C-4 | Control that is not enforced. | `privateSellerRegistration` | SRC grep (no reader outside the service); UI admits it | Medium | Remove from UI. |
| C-5 | Selectable options with no implementation. | `privateSellerPackageMode` = optional / required | SRC; selecting them blocks all personal selling | Medium | Remove options. |
| C-6 | Dead enforcement branches. | `privateSellerApprovalMode === "required"` in 4 files | SRC | Low | Remove in Phase C. |
| C-7 | Same page reachable from two navigation entries. | AdminView module `onboarding`, AdminSettings tab `onboarding` | SRC | Low | One entry under Accounts & Onboarding. |
| C-8 | Paperwork requirements and hard profile blockers are two systems for "what must a dealer supply". | dealer_paperwork_policy vs `assessDealerApplication` | SRC | Medium | Verification profile owns both; profile completeness becomes a profile item. |
| C-9 | Hosted paperwork default = nothing required, so an admin can approve any dealer who merely has a verification row. This may or may not match launch intent. | paperwork policy | HOSTED-READ no row | Medium | Decision P-4 (launch requirements). |
| C-10 | Hardcoded option lists in the UI duplicate backend enums (staff roles, plan lists, status filters). | several | SRC | Low | Serve option lists from the API. |
| C-11 | Unbound dropdowns that look like filters. | ConfigurationCenter category/status | SRC | Low | Bind or remove. |
| C-12 | No policy history beyond audit_logs; no reason, effective time, or rollback. | both policy rows | SRC | Medium | Versioned `policy_versions` table (architecture doc). |
| C-13 | Dealer state is split: `users.status`, `dealers.approved`, `dealer_verifications.verification_status`, plus (local only) `registration_applications`. | four stores | SRC + LOCAL | High | Lifecycle doc: one authoritative application state, legacy fields synchronised. |
