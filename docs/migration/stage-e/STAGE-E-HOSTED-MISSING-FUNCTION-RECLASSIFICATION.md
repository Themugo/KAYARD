# Hosted-missing functions (52) — reclassified by business relevance and security impact
Source: STAGE-E-MISSING-FUNCTION-CALLER-REGISTER.csv (52 functions called by code but absent on hosted). Detail: STAGE-E-HOSTED-MISSING-FUNCTION-RECLASSIFICATION.csv. **Local analysis only; hosted untouched.**

| Priority | Count | Meaning |
|---|---|---|
| P1 | 18 | 10 money-path functions (wallet, auction refund/settlement, re-award) that have no remediated version and need an owner policy before hosted apply; 8 Stage 5B owner-governance functions not defined in any repo migration (cannot be assessed locally) |
| P2 | 11 | Required by live callers (chat outbox, etc.); a reviewed migration exists locally, needs owner authorization to apply |
| P3 | 23 | Feature RPCs (professional assignment, support, private-seller auction proposal under the retired individual-seller model) — confirm the business still wants them, otherwise retire the callers |

**Security impact (new):** of the 44 defined locally, **0 are executable by anon or authenticated** (the 20 privileged ones fixed in 20261208130000; the rest were already server-only); all are SECURITY DEFINER with a pinned search_path where applicable. The 8 not defined locally cannot be assessed until their hosted definitions are read — they carry the highest unknown risk and must be reviewed before any hosted apply.
