# KAYARD D5 — Report-Download Payment Integrity
Defect [R: D4 F1a-e]: `kayad_purchase_inspection_report_download` accepted a reference with no payment row, set status `paid`, posted DR 1000 (cash) with 350/150 split to 5100/4000, and a second arbitrary reference posted again. Source: DEF-D3-10.
## Candidate models (decision DEC-B7, not decided here)
A. **Transaction-specific payment**: each download purchase creates a payment intent; verified payment → entitlement row → access.
B. **Prepaid entitlement/credit**: buyer buys credits (payment), each download consumes a credit (no cash event at download).
C. **Included with inspection price**: no separate fee.
Evidence: the function name, fee split (500 gross, 150 platform, 350 provider) and the `kayad_get_inspection_report_access` function suggest A, but pricing and entitlement policy are product decisions and are not inferred [I].
## Required properties (any model)
1. `report_purchases` row cannot be `paid` without `payment_id` referencing a verified payment of matching amount and purpose; enforced by CHECK/trigger.
2. Ledger posting occurs only inside the apply step after verification; requesting a download creates a pending purchase and no ledger entry.
3. Uniqueness: UNIQUE(buyer_id, report_id) active entitlement; payment reference UNIQUE across purposes; an arbitrary reference cannot create a second charge.
4. Release: `get_report_access` returns the file only when entitlement is active.
5. Failed payment: purchase `failed`, no income, no provider payable.
6. Refund/reversal: refund lifecycle; entitlement revoked (policy DEC-B8 whether already-downloaded reports are refundable).
7. Provider share: 5100 credited when the payment is verified, paid out via provider settlement (not at purchase).
8. Audit event for purchase, payment verification, access, refund.
Pause class PAYMENT_IN. Status: SPEC ONLY; tests NOT RUN.
