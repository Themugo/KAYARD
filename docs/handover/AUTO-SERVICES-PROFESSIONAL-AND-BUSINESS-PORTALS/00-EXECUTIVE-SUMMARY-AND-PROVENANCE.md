# 00 — Executive Summary and Provenance

## Provenance
* Brand: **KAYARD KE** (owner brand rule).
* Repository: https://github.com/Themugo/KAYARD. Foundation tree: `KAYARD-KE-R15-AUTO-SERVICES-INTEGRATION-CERTIFICATION-20261130B.zip` (extracted as the baseline for diffs).
* Task: R16 master prompt — Inspector & Mechanic Registration, Professional Verification, Inspection Business and Garage Operational Portals.
* No commit, push, merge, deploy or hosted migration was made by this work. Hosted Supabase was used read-only. No secrets were requested or stored.

## What R16 delivers
* Four registration choices unchanged (Personal, Dealer Business, Vehicle Inspection Business, Garage & Automotive Services Business). Inspectors and mechanics are **professional profiles** attached to a personal account, not new business types (doc 02).
* **Professional verification**: `professional_profiles`, qualifications, append-only events; submit → under review → approve / reject / more information / suspend / revoke / expire; admin queue with reasons required (docs 03, 04, 08).
* **Inspector standing policy** reconciling legacy `ghost_checker` (doc 03).
* **Garage business portal**: roles garage_admin, service_adviser, mechanic, recovery_operator; customer requests; adviser review; estimates (quotation only, decimal-safe, server-computed totals); job cards; assignment limited to confirmed members (doc 06).
* **Tenant isolation** enforced in SQL; unassigned mechanics get "not found"; customers never see internal notes (docs 07, 11).
* API: 19 operations and 8 schemas in OpenAPI (doc 12). Frontend portals for customers, garage staff, professionals and admins (docs 05, 06, 16).

## Evidence summary (disposable/local only)
See docs 13–16 and the verdict by tier in doc 19. In short: source, local tests, local browser and disposable-DB tiers PASS; hosted-copy rehearsal is BLOCKED; production migration and release are NOT approved.

## Document index
00 this · 01 audit · 02 data model · 03 inspector · 04 mechanic · 05 inspection business · 06 garage · 07 roles · 08 admin · 09 notifications · 10 discovery · 11 security · 12 API · 13 migration · 14 tests · 15 browser · 16 responsive · 17 change ledger · 18 deployment · 19 decision. Raw evidence is in `evidence/`.
