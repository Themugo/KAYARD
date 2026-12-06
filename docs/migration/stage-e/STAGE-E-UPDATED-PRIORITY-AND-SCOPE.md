# Stage E (revised): priority and scope
Governing request: core platform completion (registration, onboarding, account ownership, business management, administration, dashboard).
P0: registration reliability, onboarding, independent business ownership, RBAC, dealer approval, admin approval workspace.
P1: backend/DB integration, ledger preservation, regression.
Deferred and not claimed: escrow, settlement, auctions money flows, wallets, payouts, callback inbox, ledger consolidation, advanced reconciliation.
Constraints honoured: no hosted Supabase access or change, no stage/commit/push/deploy, no stash/reset/clean, `backend/.wtest` not recreated, no MongoDB, no weakened tests. All work on a disposable local stack (PostgreSQL 16, PostgREST, real Express backend, Vite).
Out of this stage's reach (see Outstanding Decisions): full dashboard redesign, business ownership transfer.
