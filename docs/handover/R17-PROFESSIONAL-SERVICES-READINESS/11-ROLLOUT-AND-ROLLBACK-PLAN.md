# 11 — Rollout & Rollback Plan (R17 Phase 11)

Hosted is 104+ migrations behind with no business data, so rollout is a **full-chain replay** on a restored copy first, then production. Stages D and E are **not released**.

| Stage | Scope | Entry criteria | Migrations | Permissions | Evidence required | Dependencies | Rollback condition | Owner | Release decision |
|---|---|---|---|---|---|---|---|---|---|
| **A** | Merge R16 → R16B → R17 to `main`; no deploy | Git evidence (doc 00); CI green | none | none | PR checks, doc 10 | owner git review | revert PR | Owner | **Release (merge only)** after Git evidence |
| **B** | Restored-copy rehearsal | snapshot + written approval | full chain on the copy | copy only | doc 09 type C; function diff; backfill dry-run | snapshot | discard copy | Owner + DBA | **Not yet — BLOCKED** |
| **C** | Production schema: Auto Services (inspection + garage), professional gate, capacity; businesses start **unverified**, admins approve professionals first | B passed; owner sign-off; backup taken | `20261201100000`, `20261201110000`, `20261202100000`, `20261203100000` (+ all earlier un-applied) | service_role only for RPCs | smoke after each; journey 52 equivalent on copy | B | guarded rollback scripts in `supabase/rollback/` (`kayard.allow_data_loss='on'`), restore from backup | Owner | **Conditional** on B |
| **D** | Garage operations beyond requests (dispatch, scheduling, invoicing) | built + certified | — | — | — | C | — | Product | **NOT released (not built)** |
| **E** | Service Adviser & Recovery Operator roles, recovery execution | built + certified | — | — | — | D | — | Product | **NOT released (deferred)** |

Rollback scripts never auto-apply; each is guarded and was rehearsed on disposable DBs (M4 in `r16_full_rehearsal.sh`). Rolling back R17 restores the captured hosted nearby function exactly. Data is untouched by R17 forward migration, so nothing is lost.
Post-deploy checks: capacity RPC returns for an empty business (0), nearby returns `accepting_assignments`, an unverified inspector assignment is refused.
