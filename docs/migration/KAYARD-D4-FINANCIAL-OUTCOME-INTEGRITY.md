# KAYARD D4 — Financial Outcome Integrity
Rule applied: statuses refunded/paid/settled/released are NOT evidence money moved. Tests on disposable DB with synthetic fixtures; hosted has 0 ledger entries, 0 escrows, 0 payments.
| ID | Finding | Result |
|---|---|---|
| F1 | Report download accepted for a reference with no payment row; ledger debits 1000 (cash) without payment evidence; arbitrary second reference posts again | REPRODUCED (F1a-e) |
| F2 | Service-job dispute decision sets job `refunded`, creates no refund row and no ledger entry | REPRODUCED (F2a-c) |
| F3 | Hosted 4-account chart: bid settlement fails on missing 1100, rolls back atomically; with local 1100 (asset Escrow Holdings) it goes negative (-1000) | REPRODUCED (F3a-d) |
| F4 | Inspection payment (platform_collect): booking repriced from 1000 to 2500, no received-amount check; cancelled booking can be paid; direct_provider books no ledger entry | REPRODUCED (F4a-e) |
| H-S | Subscription activation posts no ledger entry; takes caller-supplied p_amount; no payment status/amount check; replay cancels the active subscription | REPRODUCED (workaround for ON CONFLICT used in scratch) |
| H-FF1 | Forced mid-function failure after provider-share posting rolls back everything | PASS |
Account 5000 conflict: hosted = expense clearing; local seed = B2C Disbursement Payable. Ledger chart NOT changed; owner decision required.
