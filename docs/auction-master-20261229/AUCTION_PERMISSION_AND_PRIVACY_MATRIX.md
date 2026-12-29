# Actor permissions and privacy
|Actor|Intended access / deny|Verification|
|---|---|---|
|Guest, unauthenticated personal|Public listings and spectator; no registration/bid/payment|Existing guards; E2E pending|
|Incomplete/ineligible personal account|Registration eligibility required; no pass/bid|Focused registration tests|
|Eligible personal account|Existing account only; register, deposit, authorized bid|Focused unit tests, real HTTP pending|
|Manual / Daraja bidder|Verified matching recipient and correct proof/callback|Focused routing tests; provider not certified|
|Dealer owner|Own auctions, receiving methods, deposits, outcomes and refunds|Existing restrictions; DB pending|
|Authorized dealer staff|Only delegated action in dealer tenancy|Existing guards; cross-dealer journey pending|
|Unauthorized staff / unrelated dealer|No privileged action or participant PII|Full negative matrix pending|
|Organizer|Cannot bid in own auction even via current insider identity|Rechecked at eligibility/payment/bid/reaward; focused tests|
|Public spectator|Masked identity only; no payment/PII access|Existing projection; full privacy/redaction audit pending|
|Admin|Existing permission-checked policy and verification routes; no direct authenticated fee-policy DB mutation|Source + unit tests; RLS replay pending|
