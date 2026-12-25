# PR #328 correction candidate — certification pending

Source SHA aad886a45cb07d516bffaed8171b39761546afc4; main 54af3e6a8c55aae4ec11c6960ab5dbc9783f9251. This is a separate corrective branch, not an authorisation to merge another SHA.

Original CI run 51859242156 / quality job 160330089693: 10 frontend failures, 2408 passing, one skipped. Backend Quality Checks, Security Audit, Bundle Analysis, CodeQL and Public HTML succeeded. DB journeys were still running when the correction was prepared.

Changes: inventory published status vocabulary and non-sold counts made consistent; list and navigation assertions reflect intentional UI and preserve behaviour tests; auction malformed/unavailable states no longer masquerade as empty data; stale fetch results and simultaneous actions guarded; explicit tests for valid and invalid auction list responses. Restore the exact deterministic dark-theme generator output identified by the original CI test diff (423 rules from 552 classes).

Local fixture harness: five affected test suites ran, the four non-inventory suites passed (43 tests); after correcting the capacity fixture, the inventory suite passed all six tests, including 300 and 1000 listings with page-two bulk request ID assertions. Full exact-head CI, PostgreSQL/HTTP/browser journeys, screenshot inspection and inherited business release gates still required. Repository currently permits squash only; original merge-commit requirement must be resolved by owner. No production DB, manual deployment, force push, or merge.
