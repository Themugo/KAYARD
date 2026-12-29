# Dealer-led auctions — continuation audit
Baseline: Themugo/KAYARD main 9feaf9e28dbf928efb687bc29b7d5f68b8dadee2. Working copy reconciled against the remote tree (5,404 blobs); only auction-related paths and isolated evidence workflow are changed. Review-only, 29 December 2026.

**PARTIAL — not release ready.** Existing canonical routes are reused; no new account type, hosted migration, production policy activation, payments or deployment. The source audit found that a missing/unavailable verified dealer account could resolve to KAYARD's collection route, and fee accrual previously occurred before actual successful fulfilment. This slice corrects those two high-risk contracts, adds explicit bidder-role/insider rechecks, and redesigns discovery to the supplied reference.

|Area|Status|Evidence / gap|
|---|---|---|
|Dealer direct commitment|PARTIAL|Fail closed on disabled/unverified/incomplete receiving account; automated callbacks not real-provider certified.|
|Existing account registration|PARTIAL|Personal account role and eligibility checks refreshed; sign-in return/complete browser journey pending.|
|Scheduled/live competition|PARTIAL|Existing scheduler and bid engine retained; concurrency, anonymity and boundary re-certification pending.|
|Outcome and money|PARTIAL|Atomic fee at completed outcome added; new migration replay and re-award journey required.|
|Refunds and winner balance|PARTIAL|Existing dealer-direct routes retained; no fresh end-to-end certification.|
|Public discovery design|PARTIAL|Canonical visual composition replaced; 22 viewport/theme fixture captures queued.|
|All other surfaces|NOT TESTED|Existing components mapped; 38-surface redesign not complete.|
|Notifications / inspection|NOT TESTED|Existing link and delivery paths retained; actual provider selection, provider acceptance, reminder delivery pending.|

First isolated DB runner: 284/284 migrations replayed; journey 75 passed, fee-specific checks passed, two older assertions failed as detailed in the test report. Actual DB dealer_exempt scope normalized explicitly; unknown scope fails closed. Chromium installer failed before screenshots; retry using pinned separate installation. Release remains blocked.
