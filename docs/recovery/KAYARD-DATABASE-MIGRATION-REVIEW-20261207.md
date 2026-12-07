# KAYARD KE — Database & Migration Review (2026-12-07)
- 242 migrations in HEAD; latest `20261208170000`. Forward-only, additive, idempotent, owner-run.
- Two launch migrations exist only in HEAD and are NOT applied to hosted Supabase (owner approval required).
- RISK L-15 (new): 21 same-name migration pairs have DIFFERENT content between refs. Never take migrations from an old ref; never renumber or delete. Before any hosted apply, owner compares hosted `schema_migrations` ledger with HEAD files by version AND checksum.
- No hosted read/apply was done in this audit.
- 14 candidate launch migrations remain pending owner decision (see docs/launch/HOSTED-MIGRATION-LEDGER-20261207.md).
