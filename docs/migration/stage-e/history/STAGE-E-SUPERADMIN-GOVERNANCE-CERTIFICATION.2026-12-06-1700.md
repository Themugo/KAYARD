# Superadmin Governance — Certification Record
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · All evidence from a DISPOSABLE local stack (PostgreSQL 16 + PostgREST + the real Express backend + Vite + Chromium). Hosted Supabase was not touched.
**Status: TESTED (read-only workspace) / IN PROGRESS overall. Not CERTIFIED.**

`/admin/platform-governance` (superadmin only; separate from the existing `/admin/governance`) shows real counts from real tables (privileged access, onboarding authority setting, application and transfer counts). No control is shown without a working backend. Live J10 16/16; browser S1–S5: page renders, figures equal the API, ordinary admin sees no page and the API returns 403, sidebar link superadmin-only. Direct suspension by superadmin and reinstatement verified through the UI (D11–D12). Last-superadmin protection: ledger test E3-C1 (concurrent mutual suspension leaves one active superadmin) — re-run green.

**Gaps:** no mutation controls (permission editing, authority switching UI) built; last-superadmin protection not re-tested via browser.
