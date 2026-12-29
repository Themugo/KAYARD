# Authoritative flow and state matrix
Status denotes coverage of this review slice, not production certification.

|Transition|Allowed actor / prerequisite|State / protection|Status|
|---|---|---|---|
|Discover auction|Guest or personal account; published records|Live, scheduled, ended; honest unavailable state|PARTIAL|
|Optional inspection|Customer on canonical car detail|No bid registration requirement; actual provider workflow still needs E2E|PARTIAL|
|Register|Existing personal account, eligible, terms, not insider|Registration and eligibility refreshed; no extra account|PARTIAL|
|Manual deposit|Configured verified dealer recipient; existing manual route|Proof pending, reviewed, rejected/approved; no fake success|PARTIAL|
|Daraja commitment|Verified dealer credentials + feature flag + published scope|No platform fallback; missing/mismatched receipt and amount do not activate|PARTIAL|
|Bidder pass|All registration requirements met|Existing authorization rules; recheck before bid|PARTIAL|
|Wait / start|Organizer schedule|Existing scheduler; boundary and concurrency certification pending|NOT TESTED|
|Live competition|Eligible registered bidder; public spectator read only|Existing increment/reserve, masked identities, audit|PARTIAL|
|Close / re-award|Authorized existing closure/exception operation|Winner/payment_due or no sale; no new fee at close/re-award|PARTIAL|
|Winner balance|Official winner and verified seller instructions|Dealer-direct only in dealer model; full flow remains to be certified|PARTIAL|
|Refund|Non-winner and authorized dealer ops|Existing request / proof / recorded actual refund, not automatic platform custody|PARTIAL|
|Collect / transfer|Winner/dealer approved completion|Completed + paid + collected + transfer complete + reserve met|PARTIAL|
|KAYARD dealer fee|Enabled effective policy snapshot|Above reserve or fixed; one fee at eligible completed sale; no retroactivity|PARTIAL|
