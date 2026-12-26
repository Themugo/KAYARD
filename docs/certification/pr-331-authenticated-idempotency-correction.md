# Phase 3A — certification correction

## Source and failed gate

PR #331 head `a35d417bed4b5a791efc0ebc8074bad604e0e406`, base `54af3e6a8c55aae4ec11c6960ab5dbc9783f9251`, passed frontend/backend CI, CodeQL and Public HTML workflows. DB Journeys run 51865838984, job 160351252063, failed journey 35: anonymous POST /api/escrow/:id/dispute returned 409 instead of 401/403. The original PR was not merged.

The mount-level replay middleware ran before authentication and route parameter resolution. For a dispute it could derive a shared key from empty actor/escrow identities. It also ran before provider callback validation. This correction removes the mount-level replay coordination from the affected routes and retains route-local replay protection after the established authentication/permission or callback validation guards. Invalid dispute reasons are rejected instead of being used as replay keys; no escrow status or funds are independently changed.

## Evidence required from the replacement head

- Strict authorization matrix journey 35, without an anonymous-bid exception.
- Journey 80: sixteen concurrent anonymous bid/dispute requests with and without replay keys on legacy and v1 routes, no anonymous dispute audit entries, and authenticated malformed reason checks.
- Journey 23: query the exact fixture dealership for public listing visibility; avoid unrelated listings hiding the fixture when the public collection is crowded. The publication and moderation assertions remain required.
- Journey 81: real browser and PostgreSQL checks at 300 and 1000 inventory records; exact page-two bulk request identities and resulting paused records; persisted marketing creation and updates; no fabricated delivery metrics; anonymous/personal access refusal; responsive screenshots.
- All existing frontend/backend, CodeQL, Public HTML, database journey, auction, Leads and inherited release gates. Inspect actual responsive screenshots from the replacement head. Missing or skipped required proof is not a pass.

The 33 focused replay/route regression tests and the independent 12 assertions in journey 80 passed locally on a disposable database. Each new candidate still requires complete official CI and user approval of its exact SHA. The prior journey 35 baseline of 195 invalid-body 5xx responses and any unverified provider integration or inherited release blocker must not be described as resolved by this narrowly scoped correction. Test provider stubs do not certify live external delivery. No production database, deployment or payment was touched.

Phase 3B remains on PR #332 and must not be merged until Phase 3A is certified, squash-merged to main, and the resulting tree is verified.

## PR #333 follow-up: source contract alignment

PR #333 exact head `af75c25b3b1a5c1eb4e693902a24cc16dd4c1741` passed frontend quality, bundle analysis, security audit, CodeQL and Public HTML, but backend workflow run 51899082563, job 160458053853, failed: `tests/regression/guestAccessContract.test.js` expected mount-level replay protection before authentication. This is a stale static source expectation of the defect fixed above. The correction changes only that regression test and this document. It asserts that the legacy/versioned mounts retain CSRF; bid, escrow and dispute write routes authenticate before replay coordination; and the machine callback validates provider IP and payload before coordinating replay. The required handler remains attached. Runtime application source and financial safeguards are unchanged.

Focused local regression: 58/58 tests across four suites passed. The prior local matrix refused anonymous write routes but recorded a missing HTTP response (`-1`) on the dealer dispute-status request; that matrix result is not a pass. The earlier 193 baselined invalid-input 5xx routes remain unresolved. Official full certification at the replacement head, including strict real HTTP journeys, responsive artifact inspection, and all inherited blockers, remains mandatory.

Isolated rerun on the same #333 runtime source: migrations 274/274; strict authorization matrix 5/5 (738 enumerated write routes, 711 probed with every actor, 63 governed policy entries); real idempotency HTTP regression 12/12. This resolves the earlier missing-response test failure in the isolated run, without weakening the test. It still reported 194 previously baselined invalid-input 5xx routes; those remain disclosed and are not certified as fixed.
