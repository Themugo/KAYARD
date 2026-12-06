# Superadmin Governance — Certification Record (second pass)
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · Evidence from DISPOSABLE local stacks only. Hosted Supabase untouched.
**Status: IN PROGRESS. Read-side TESTED; mutation side deliberately limited. Not CERTIFIED.**

## Delivered (backend-enforced, audited, superadmin-only, 0 fabricated figures)
`/admin/platform-governance` now has four tabs: **Overview** (counts from real tables), **Privileged accounts** (roster of every admin and superadmin: status, last active), **Audit history** (server-side filtered/paginated governance audit rows with whitelisted detail keys, no IPs), **Security signals** (bans, suspended dealers, refused/failed actions in a 1/7/30/90-day window). Live J10 **37/37**; vitest tabs + error state; browser: every tab at six viewports (portal run) with no overflow/alert; ordinary admin, personal, dealer and anonymous callers refused (401/403) on all three new endpoints.

## Directive items
| Item | Status | Notes |
|---|---|---|
| Admin management | PARTIAL | Roster read-only. Granting/changing/removing admins is **owner-gated by the existing three-tier design** (`/api/admin/staff` = superadmin + System Owner). Giving superadmin write access would change that hierarchy: not done without a decision (DEC-G1). |
| Privileged role governance | PARTIAL | Existing owner-gated Staff/Permissions pages; audited. |
| Onboarding authority | READ-ONLY here | Setting `dealerDecisionAuthority` is changed through the existing owner onboarding settings (Stage 5) — not duplicated. |
| Platform security | TESTED (read) | Signals + J11 session revocation / ban / suspension enforcement 19/19. |
| Account enforcement | TESTED | Existing audited routes: ban (rank rules), dealer suspension (superadmin), reinstatement; J11, J8, browser D10–D12. |
| Governance audit history | TESTED | New endpoint + tab. |
| Platform settings | EXISTING | Owner/superadmin settings pages unchanged. |
| Operational oversight | EXISTING + overview counts | |
| Last-active-superadmin protection | TESTED | Ledger E3-C1 (concurrent mutual suspension), re-run green; J11-14/15 (superadmins immutable through the user routes). |
| Ordinary admin cannot gain superadmin power | TESTED | J11-13/16, J10 refusal matrix. |
| No routine dealer listing approvals added | CONFIRMED | None introduced. |
