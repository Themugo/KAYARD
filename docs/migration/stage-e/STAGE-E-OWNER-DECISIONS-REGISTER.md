# Owner Decisions Register
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · Evidence from DISPOSABLE local stacks only. Hosted Supabase untouched.
The personal no-approval and dealer one-time-approval rules are **not** open decisions.

| ID | Decision needed | Current behaviour / default | Blocks |
|---|---|---|---|
| DEC-A1 | Duplicate phone numbers across accounts | Allowed | uniqueness migration |
| DEC-B1 | Dealer approval authority default | `owner_only` (`admins` supported) | — |
| DEC-B2 | **Dealer ownership model: Option 1 (account succession) or Option 2 (independent dealer business entity)** — see STAGE-E-DEALER-OWNERSHIP-DESIGN-OPTIONS.md | Dealer transfer not possible; garage/inspection transfer works | any dealer transfer, multi-business dealers |
| DEC-B3 | Exceptional (admin-assisted) ownership-transfer review | Not implemented | — |
| DEC-C1 / C2 | Garage/workshop and inspection-company onboarding requirements and whether an approval step applies | Not invented; businesses show "under_review" | — |
| DEC-E1 | Business role definitions per business type | Existing roles retained | staff UX |
| DEC-F1 | Migration timestamps: renumber the 12 future-dated files (20261207/08) once, before hosted application | Kept; ordered after committed chain | hosted apply |
| DEC-F2 | Owner approval to read hosted definitions/grants/storage policies and to apply the six core migrations | Not touched | hosted apply |
| DEC-G1 | May superadmins (not only the platform owner) grant/revoke admin roles? | Owner-gated (three-tier) | superadmin admin-management UI |
| DEC-G2 | Bids "suspicious" tab: build the flagging job or remove the tab | 503 by design | Bids page |
| DEC-G3 | Are the 17 + 6 "feature unverified" hosted-missing RPCs still wanted? | Unknown | P3 list |
| DEC-G4 | cms_website_settings is world-readable: confirm it holds no secrets on hosted | Unverified | — |
| DEC-H1 | Authoritative email sending domain (test expects noreply@kayad.space; code defaults to no-reply@kayard.co.ke; Brevo needs the sender validated) | Failing test left unchanged | email deliverability |
| DEC-I1 | Remove/de-duplicate the 871 committed evidence PNGs and shrink .git (history rewrite) | Not done; lean zip + evidence archive used instead | repo clone size |
| DEC-I2 | Business owner verifying email on another device lands on dashboard, not the business application: accept, or add a "finish setting up your business" prompt | Open | business onboarding completion |
