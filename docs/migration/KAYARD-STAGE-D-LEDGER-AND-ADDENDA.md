# KAYARD Stage D — execution ledger and addenda to KAYARD-02/03/04/05/06/07/10/13
Earlier reports are preserved unchanged; corrections are recorded here (no overwrite).

## Execution ledger
| Item | Status |
|---|---|
| Working tree verification (git status/diff/stash) | NOT COMPLETED — the device shell timed out on the Windows mount; no git command was run by this session after Stage C and no staging/commit/push was performed. Run the preserve checks locally. |
| Shim default-ACL correction + replays (228/228 ×2, no-auto-RLS 228/228, ≤0922 123/123, dumps identical) | REHEARSED ON DISPOSABLE DATABASE |
| D1 17 mismatches | VERIFIED at statement-hash level; 3 material read in full; 10 newer money functions hash-level only |
| D2 26 hosted-only functions | VERIFIED (metadata, hashes, dependencies); full bodies NOT preserved (extraction SQL provided) |
| D3 financial tests | PARTIAL (ledger, refund, concurrency); rest NOT TESTED |
| D4 RLS role tests | PARTIAL |
| D5 additional ACL findings | VERIFIED (refresh function, is_admin, default ACLs) |
| D6 backend impact | VERIFIED (logs 24 h, 116 names, 52 missing) |
| D7 dependency graph | IMPLEMENTED LOCALLY (catalog-derived; function→table scan partial) |
| D8 object classes | VERIFIED (class-level) / column-level NOT DONE |
| D9 plan | READY FOR OWNER APPROVAL (steps 1,2 rehearsed) |
| Gate 1 / 1b | READY FOR OWNER APPROVAL — not applied. Gate 1c WITHDRAWN. |
| Production changes | NONE |

## Addenda
- **KAYARD-02**: replace "27 client-executable kayad_* after replay" and "157 anon-SELECT tables" (shim artefacts) with the corrected facts in KAYARD-C-ACL-PARITY. Add D1 numbers (71 / 8 / 19).
- **KAYARD-03/04**: name-level parity is insufficient; 27 same-named functions differ. Effect status for 8 later migrations is "hosted behind"; for hotfixed bodies "hosted ahead (MISSING_SOURCE)".
- **KAYARD-05**: see KAYARD-D1 (13 cosmetic, 1 minor, 3 material of 17).
- **KAYARD-06**: hosted `is_admin()` owner-only vs local grant; 26 hosted policies depend on it; dormant (no authenticated SELECT on inspection_*). Authenticated has SELECT on 3 hosted tables (local 9).
- **KAYARD-07 (registration)**: hosted `uq_users_email_normalized` present (earlier claim it was missing is withdrawn); `users_role_check` still admits individual_seller; migration 20261206090000 tested on disposable DB earlier; hosted `kayad_register_identity_atomic` differs from both local versions (≈8 of 12 statements) — must be diffed before applying 20261206090000.
- **KAYARD-10**: superseded by KAYARD-19 for ordering.
- **KAYARD-13**: Gate 1 unchanged; Gate 1b has a script; Gate 1c withdrawn; Gate 2 (replay) may be moot because replay is verified on disposable DB; new owner decisions: baseline-capture (step 3), ledger account alignment (step 6), `is_admin` policy (step 10), `kayad_owner_*` source (step 8).
