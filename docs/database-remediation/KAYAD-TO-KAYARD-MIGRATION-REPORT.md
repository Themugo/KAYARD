> **Evidence rule.** Everything marked LOCAL was executed in a sandbox on a fresh PostgreSQL 16 replay. Everything marked HOSTED is **BLOCKED / UNKNOWN**: the sandbox cannot reach Supabase (DNS fails; the HTTPS proxy returns 403 for the project host), so the hosted database was **not inspected** and nothing below claims otherwise.

# KAYAD to KAYARD identity audit
Counts outside `supabase/migrations` and docs (LOCAL grep): `KAYAD` 1154, `KAYAD-KE` 4, `kayad_` 1988 (about 150 source files).
Classification and decision:
- `kayad_*` database functions/tables (e.g. `kayad_register_identity_atomic`, `kayad_create_dealer_listing_atomic`): **live production object names, called by the backend. Do NOT rename blindly.** A rename needs compatibility wrappers (new name delegating to old), a deploy of backend using the new name, then later removal, each with approval.
- Historical migration files: preserved untouched.
- User-visible brand text: should read KAYARD KE; brand-text-only changes are safe but were not bulk-applied in this release to avoid mixing with the production fixes. Proposed as a separate reviewed change.
- New objects in this release use the existing `kayad_` prefix for consistency with the functions the backend already calls; they can be given KAYARD aliases in the same wrapper pass.
