# KAYARD D5 — Owner Decisions Register

Separated into Technical, Business, Security and Production authorisation. Nothing is silently decided. Fields: decision, options, evidence, recommendation, risks, dependencies, consequence of delay.

## Technical
### DEC-T1 — Adopt one posting layer with balanced transactions and integer minor units
- Options: (a) keep numeric single-line posting; (b) transaction header + lines, bigint minor units
- Evidence: D4 F1-F4, H-S2; D2 ledger primitive
- Recommended: (b)
- Risks: Migration effort; wrapper needed during transition
- Dependencies: none
- If delayed: Each fixed function re-introduces ad-hoc postings

### DEC-T2 — Status columns meaning money moved require a committed ledger txn id
- Options: (a) trust status; (b) CHECK/trigger
- Evidence: D4 F2, H-S2, DEF-02
- Recommended: (b)
- Risks: Existing rows: hosted has 0, so safe now
- Dependencies: DEC-T1
- If delayed: Contradiction states persist

### DEC-T3 — Fix activation before Gate 1b
- Options: (a) grant now; (b) fix then grant
- Evidence: D4 G1B-8
- Recommended: (b)
- Risks: Delay of 6 callable-but-untested functions
- Dependencies: subscription fix
- If delayed: Activation stays broken either way; granting would expose a failing path

## Business
### DEC-B1 — Which flows exist at launch (escrow vs direct, auctions custody, bank rails)
- Options: per owner
- Evidence: auction rules in project memory; hosted data 0 rows
- Recommended: owner decides
- Risks: Building unused paths
- Dependencies: none
- If delayed: Design rework

### DEC-B2 — Refund policy per flow (who may approve, limits, time windows)
- Options: per owner
- Evidence: none in repo that is authoritative [U]
- Recommended: owner decides; recommend dual approval over a KES limit
- Risks: Wrong limit
- Dependencies: DEC-S1
- If delayed: Refunds unusable or abused

### DEC-B3 — Commission rounding rule
- Options: half-up on commission, remainder to seller (recommended); whole-KES; 2dp
- Evidence: D2 X4 inconsistency
- Recommended: half-up in minor units
- Risks: Cents differences
- Dependencies: DEC-T1
- If delayed: Inconsistent amounts between flows

### DEC-B4 — Currency
- Options: KES only (recommended) vs multi-currency
- Evidence: no evidence of non-KES
- Recommended: KES only with currency column
- Risks: Future FX work
- Dependencies: DEC-T1
- If delayed: none

### DEC-B5 — Subscription revenue recognition
- Options: recognise at charge (recommended) vs deferred
- Evidence: no deferral logic exists
- Recommended: at charge
- Risks: Accounting treatment
- Dependencies: chart 4100
- If delayed: Accountant review later

### DEC-B6 — Auction fee/forfeiture rules and refunds
- Options: existing project auction rules
- Evidence: memory: KAYAD auction rules (commitment fees, custody, refunds)
- Recommended: implement exactly the approved rules; confirm 4400/4410 usage
- Risks: Mis-posting
- Dependencies: chart
- If delayed: Auction functions stay missing

### DEC-B7 — Report-download model
- Options: A per-download payment, B prepaid credits, C included
- Evidence: D4 F1 amounts 500/150/350 only
- Recommended: owner decides (lean A)
- Risks: Pricing assumptions
- Dependencies: none
- If delayed: Report fees stay unverified

### DEC-B8 — Refundability of downloaded reports
- Options: yes/no/partial
- Evidence: none
- Recommended: owner decides
- Risks: Fraud
- Dependencies: DEC-B7
- If delayed: none

### DEC-B9 — Chat delivery/read receipts scope
- Options: as migration vs extended
- Evidence: outbox design
- Recommended: as migration
- Risks: Scope creep
- Dependencies: none
- If delayed: none

## Financial
### DEC-F1 — Custody model: single payable (2000) vs asset+payable mirror (1100+2000)
- Options: (a) 2000 only; (b) 1100 mirror
- Evidence: hosted bid settlement credits 1100; D4 F3
- Recommended: (a) if funds sit in the platform float account 1000; (b) only if a separate escrow bank account exists
- Risks: Negative balances if misclassified
- Dependencies: DEC-B1
- If delayed: Bid settlement stays broken

### DEC-F2 — Account 5000 resolution
- Options: (a) retype hosted 5000 to liability; (b) keep expense, put payable at new 2300
- Evidence: hosted 5000 expense, 0 entries; local payable; payout is not an expense
- Recommended: (b); recheck 0 entries immediately before
- Risks: Local functions need re-pointing
- Dependencies: DEC-F1
- If delayed: Clash blocks every local payout function

### DEC-F3 — Introduce 2200/3000/4200/4300
- Options: now vs when a consumer exists
- Evidence: no consumer in either codebase
- Recommended: defer
- Risks: none
- Dependencies: none
- If delayed: none

### DEC-F4 — Bank account 1200
- Options: needed if bank rails used
- Evidence: local refund path only
- Recommended: decide rails
- Risks: Refund fails on missing account
- Dependencies: DEC-B1
- If delayed: Local refund unusable

## Security
### DEC-S1 — Authority hierarchy
- Options: matrix in admin doc
- Evidence: D4 A1-A5
- Recommended: approve matrix
- Risks: Operational friction
- Dependencies: owner role
- If delayed: Admin can ban superadmin today

### DEC-S2 — Refunds/reversals during pause
- Options: allow emergency (dual approval) vs block all
- Evidence: control design
- Recommended: allow emergency
- Risks: Abuse of emergency flag
- Dependencies: control guard
- If delayed: Customers stuck during incidents

### DEC-S3 — Does payments pause also block payouts
- Options: separate vs coupled
- Evidence: control design
- Recommended: separate flags
- Risks: Operator error
- Dependencies: none
- If delayed: none

### DEC-S4 — Who may activate/deactivate pauses
- Options: superadmin / owner; deactivate needs second approver
- Evidence: registry has no such rule
- Recommended: as stated
- Risks: Delay in recovery
- Dependencies: none
- If delayed: Flags remain ineffective

### DEC-S5 — Owner exemption from ban check
- Options: keep (lockout prevention) vs remove
- Evidence: auth.js isOwnerUser exemption
- Recommended: keep with verified owner and logging
- Risks: Compromised owner
- Dependencies: Stage 5B
- If delayed: none

### DEC-S6 — `is_admin` policy
- Options: carry-over item from earlier stages
- Evidence: earlier reports
- Recommended: owner decides
- Risks: -
- Dependencies: -
- If delayed: Unresolved

### DEC-G2 — Suspended user self-reactivation / password reset
- Options: allow vs deny
- Evidence: none
- Recommended: deny for banned, owner decides for suspended
- Risks: -
- Dependencies: session design
- If delayed: none

## Production authorisation
### DEC-M1 — Baseline-capture migration for hosted-only objects
- Options: approve/decline
- Evidence: admin control plane has no migration source
- Recommended: approve (metadata only)
- Risks: None to data
- Dependencies: none
- If delayed: Hosted-only governance not reproducible

### DEC-M2 — Split NOTIFY pgrst and communication_event_controls out of Stage 5B
- Options: yes/no
- Evidence: candidate contents
- Recommended: yes
- Risks: -
- Dependencies: Stage 5B
- If delayed: Unrelated side effects ship with owner migration

### DEC-P1 — Apply Gate 1
- Options: approve/decline
- Evidence: D4 15/15; settlement-trigger path NOT RUN
- Recommended: approve after that extra test
- Risks: Lead/outcome RPCs lose client access (none expected)
- Dependencies: none
- If delayed: anon can call 4 functions

### DEC-P2 — Apply chat outbox migration
- Options: approve/decline
- Evidence: D3 15/15; worker e2e NOT RUN
- Recommended: approve after worker e2e
- Risks: -
- Dependencies: none
- If delayed: chat API/worker keep failing 404

### DEC-P3 — Gate 1b (all seven or partial)
- Options: after activation fix
- Evidence: D4 12/13
- Recommended: after fix
- Risks: -
- Dependencies: DEC-T3
- If delayed: Subscription management calls keep failing permission denied

### DEC-P4 — Stage 5B apply (M1,M2,M3)
- Options: per plan
- Evidence: D4
- Recommended: M1/M2 first; M3 after two owners
- Risks: Owner lockout
- Dependencies: DEC-M2
- If delayed: Owner governance remains env-only/missing

### DEC-P5 — Domain kayad.co.ke (carry-over)
- Options: pending
- Evidence: earlier stages
- Recommended: no action in D5
- Risks: -
- Dependencies: -
- If delayed: none
