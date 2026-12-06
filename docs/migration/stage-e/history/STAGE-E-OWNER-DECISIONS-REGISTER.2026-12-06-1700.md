# Owner Decisions Register
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · All evidence from a DISPOSABLE local stack (PostgreSQL 16 + PostgREST + the real Express backend + Vite + Chromium). Hosted Supabase was not touched.
The personal no-approval rule and the dealer one-time-approval rule are **not** open decisions.

| ID | Decision needed | Current behaviour / default |
|---|---|---|
| DEC-A1 | Duplicate phone numbers across accounts | Still allowed; unique-phone policy undecided |
| DEC-B1 | Approval authority default | `owner_only` (setting `dealerDecisionAuthority`; `admins` supported) |
| DEC-B2 | Dealer-business ownership transfer | Not possible: a dealer business *is* a user account (cars.dealer_id = users.id). Needs a model decision (separate business entity vs account hand-over) |
| DEC-B3 | Exceptional (admin-assisted) ownership-transfer review | Not implemented; transfers are owner-initiated only |
| DEC-C1 | Garage/workshop onboarding requirements and whether approval applies | Not invented; registers as personal identity then creates a business (shows "under_review") |
| DEC-C2 | Inspection-company onboarding requirements/approval | Same |
| DEC-E1 | Business role definitions (owner/manager/staff per business type) | Existing roles retained; definitions undecided |
| DEC-F1 | Migration timestamp policy (future-dated 20261207/08 set) | Ordered after committed chain; confirm or renumber before hosted use |
| DEC-F2 | Hosted application of the three new migrations and classification of hosted-missing functions | Not applied; pending owner go-ahead |
