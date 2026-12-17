> **Evidence rule.** Everything marked LOCAL was executed in a sandbox on a fresh PostgreSQL 16 replay. Everything marked HOSTED is **BLOCKED / UNKNOWN**: the sandbox cannot reach Supabase (DNS fails; the HTTPS proxy returns 403 for the project host), so the hosted database was **not inspected** and nothing below claims otherwise.

# Migration execution log
| Where | Action | Result |
|---|---|---|
| LOCAL fresh PG16 | replay 250 migrations | 0 failures |
| LOCAL | re-apply 10 listing/governance migrations | all replay-safe |
| LOCAL | apply + re-apply `20261214100000` | OK |
| LOCAL | reconciliation probe positive/negative test | passed |
| HOSTED | anything | **NOTHING EXECUTED. No hosted migration was applied.** |
