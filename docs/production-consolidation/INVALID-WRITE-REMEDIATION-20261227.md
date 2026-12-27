# 27 December 2026 — Invalid-write audit and release remediation

This is an incremental correction, not a Phase 3 completion or a production release. The frozen reference is PR #341 at `b3ee6f06f84585265572e74f645043c50f9d01e2`, base `8349987cc69b913f20d8eb0327d5a59be456f686`.

## Official reference evidence

- CI 51969674824: all four jobs successful; dist artifact 17920312275.
- CodeQL/Gitleaks 51969674774: both jobs successful; Gitleaks SARIF 17919983722.
- Public HTML 51969674740: success.
- DB Journeys 51969674819 / job 160681463416, artifact 17920744868: `summary.txt` reports migrations 277/277, overall PASS, all enumerated journey exits zero. `stack.txt` confirms PostgreSQL 16.16, PostgREST 12.2.3, Redis 8.0.5, Node 22.22.2, readiness and authenticated REST/proxy reads. Journey 79 log records all 16 genuine customer directory/profile/history screenshot checks, at 320/390/768/1440 widths, without overflow or page errors. This is disposable CI, not evidence that the hosted database was upgraded.
- Journey 35 log: 740 static routes, 713 all-actor probes, 10 unmounted, 17 anonymous-only (self-service). T1/T2/T3/T5/T6 passed, including the allowance for historic failures. The downloaded `35_write_register.json` contains **194** routes with at least one 5xx. 110 max status 500, 83 max status 503, one 501. 80 of these are explicitly `FEATURE_NOT_PROVISIONED`; 44 show generic `Server Error`. The balance has detailed domain/schema/provider failures. These are not closed just because CI passed.
- Among the 202 baseline keys, five had conclusive non-5xx responses in the register; three legacy `/api/admin/ads` routes no longer appear (legacy CRUD explicitly removed in adminRoutes.js). Never count unprobed routes as proven fixed. There were no new 5xx route keys in the published register.
- 53 actor attempts across 17 routes returned 429 even after the old retry loop. A 429 is not evidence that an actor reached the intended guard or validation. The prior register also preceded unexpected-5xx retries. Neither is sufficient for full invalid-request certification.

## Corrective batch

- Escrow account POST/PATCH: reject absent bank details with 400, no writes. Missing edit/delete target returns 404, and a referenced account refuses deletion with 409. Only the explicit primary-key update no-row condition is mapped; database outage continues to propagate.
- Admin auction force-end: a missing car returns 404 without entering the atomic close; genuine close failures still produce 500. Existing successful closes use the same service.
- Ten governance create routes validate their required non-default text fields against the real migration and database adapter mapping before writing/auditing. The authorization order, update semantics, audit outage behavior, and both camelCase and snake_case input compatibility remain intact.
- Journey 35: retry throttled probes after Retry-After, persist final statuses after re-probes, and fail if any attempted actor remains throttled or has a transport failure. Raise the existing configurable create limit only in the loopback disposable runner, consistent with its existing high test-only global/auth/admin limits. No production rate-limiter defaults or guards changed.
- Local Node 22.22.2: 55/55 targeted Jest tests in three suites; release validator PASS; journey shell/JS syntax PASS. The full journey must run on the corrected SHA before retiring any of the 202 baseline entries. No claimed new 5xx total.

## Hosted release blockage (read-only inspection)

Hosted migration ledger still ends at `20261223031318 kayard_identifier_rename`. Catalog on 27 December confirmed the following required functions absent: `kayard_manual_collection_current`, `kayard_manual_dealer_payment`, `kayard_dealer_leads_page`, `kayard_dealer_lead_edit`, `kayard_dealer_customers_page`, `kayard_dealer_customer_timeline`, `kayard_dealer_reputation_page`, `kayard_dealer_review_action`. The function name `gov__dealer_may_publish` exists; existence does not certify the corrected definition. No production data exported and no hosted changes made. The seven migration reconciliation and verified backup/restore sequence in EXECUTION-CHECKPOINT.md remains mandatory.

## Next gates

Re-run all official workflows on the corrected head. Inspect the final complete actor matrix and 35/79 artifacts; reclassify each remaining route according to its actual application/database/provider failure. Do not convert missing schema, provider outages or unimplemented features indiscriminately to 400 to silence the audit. Determine whether unavailable capabilities should be provisioned or intentionally retired with separate product decisions and preserve explicit failure semantics until then. Address all remaining concrete invalid-body/unknown-ID defects and verify the existing-schema upgrade, hosted readiness, actual browser journeys, production verification and precise commit identity. No merge or deployment until all mandatory gates close and the corrected exact SHA has separate approval; no hosted migrations without explicit approval. No Phase 4.
