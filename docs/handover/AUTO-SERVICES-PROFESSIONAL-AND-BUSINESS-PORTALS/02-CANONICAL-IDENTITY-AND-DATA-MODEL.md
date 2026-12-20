# 02 — Canonical Identity and Data Model

Eleven things are kept **separate** on purpose. None implies another.

| Concept | Where it lives | Who can change it |
|---------|----------------|-------------------|
| User account | `users` | the person (profile), governance (status/ban) |
| Professional identity | `professional_profiles` (one per user per profession: `inspector`, `mechanic`) | the person edits a draft; governance decides status |
| Credentials / qualifications | `professional_qualifications` (person-level) and `provider_credentials` (business-level) | person declares; governance verifies |
| Business | `inspection_providers` (`business_type`: `inspection_company` / `garage_business`) | owner |
| Ownership | `inspection_providers.user_id` | not transferable by any API in R16 |
| Membership | `inspection_staff` (`affiliation_status`, `is_active`) | invitation → accept → business confirm (both sides) |
| Staff role | `inspection_staff.access_role` | owner / garage_admin / org_admin by rank; DB-enforced |
| Professional verification | `professional_profiles.status` | **governance only** (admin / superadmin) via `kayard_professional_decide` |
| Business verification | `inspection_providers.verification_status`, `lifecycle_stage` | governance only |
| Service eligibility | `provider_service_capabilities.status='verified'` per category | governance only |
| Publication | `lifecycle_stage='ACTIVE'` + `verification_status='verified'` | governance only |

Consequences enforced in code and tests: professional approval grants **no** business access (journey 49 V13); business verification does not verify employees (journey 46 L13); a garage-only role cannot exist in an inspection business (DB trigger, journey 49 M1).

## New tables (migration `20261201100000`, `20261201110000`)
`professional_profiles`, `professional_qualifications`, `professional_events` (append-only trigger), `garage_estimates` (versioned, `UNIQUE(job_id,version)`, one open estimate per job via partial unique index, `CHECK total = subtotal + tax_amount`), `garage_estimate_items` (`CHECK line_total = round(quantity*unit_price,2)`), `garage_job_cards` (one per job). Existing `service_jobs`/`service_job_events` are **extended**, not replaced (new columns, wider status CHECK).

## Money
`NUMERIC(14,2)` with SQL decimal arithmetic. No floating point is used to compute a stored total: the browser sends line quantities and unit prices (max 2 decimals) and the database computes line totals, tax (basis points 0–3000 chosen by the garage) and the total. The UI preview uses integer-cent arithmetic and is labelled "the server recalculates". **Estimates are quotations, not payment requests; no payment is created** (journey 49 E10).

## RLS and grants
All new tables: RLS enabled, privileges revoked from `PUBLIC`/`anon`/`authenticated`, granted to `service_role` only. All new functions are `SECURITY DEFINER`, `search_path` pinned, executable by `service_role` only.
