# Admin Control Centre — Implementation Plan (awaiting review; nothing below is started)
Rules: local DB only; migrations never applied to hosted without explicit authorisation; no commit/push/deploy by me; each slice ends with a report.
| Slice | Scope | DB change | Flag | Key tests |
|---|---|---|---|---|
| **E1-fix (staff)** | RC-1 catch 23505→idempotent 409; UI in-flight lock; RC-2 delivery-failed state shown honestly; RC-3 require approved dealer; fix legacy `DealerTeam.jsx` | none (RC-3 reuses status) | none | concurrent-invite test (3 parallel → 1×201 + 409s), unapproved dealer 403, email-fail UI |
| E2 | Invitation/membership lifecycle: cancel, expire sweep, suspend/restore pending, history, last-owner guard, transactional audit | additive migration + rollback | `dealerTeamLifecycleV2` | SQL tests, 17 scenarios from brief |
| E3 | Nav shell: 7 groups, aliases for old URLs, mobile drawer, single header | none | `adminNavV2` | route smoke, a11y, 320–wide viewports |
| E4 | Dashboard/page consistency, authoritative metrics, "Unavailable" states | none | — | metric-source tests |
| E5 | Platform staff vs dealer staff separation, 2nd Super Admin approval, last-SA protection, re-auth, break-glass; wire E1 registry to the 47 write routes | uses E1 tables | — | permission matrix tests |
| E6 | Registration governance integration (`gov_transition_registration`) | E1 (local) | onboarding policy stays OFF | lifecycle tests |
| E7 | Global error screen (needs repro input), bid queue: build flagging or explicit not-provisioned UI, health | maybe `bids.is_suspicious` migration (separate approval) | — | |
| E8 | Certification (matrix) | — | — | full matrix |
Migration order: E1 governance (already local) → E2 → (E7 optional). Rollback: `supabase/rollbacks/*.down.sql` per migration; flags default off.
**Risks:** hosted schema drift (RC-5) unverified; E1 governance not yet reviewed by you; in-memory lockout until lockout slice.
**Needs your decision/authorisation:** (1) send exact failing error/HTTP status/requestId + screenshot of global error; (2) authorise read-only hosted schema preflight; (3) authorise E1-fix (staff) first; (4) dealer-admin role yes/no; (5) lockout slice timing; (6) `kayard_identity_set_status`; (7) dealer-approval gate; (8) E2 authorisation.
