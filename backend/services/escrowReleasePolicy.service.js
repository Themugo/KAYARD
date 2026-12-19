// backend/services/escrowReleasePolicy.service.js
// ONE resolver for the escrow release period (owner decision 1, 2026-12-18).
//
// Authority order:
//   1. Persisted policy: platform_config.escrow_rules.releaseDays (valid integer MIN..MAX)  -> source "persisted"
//   2. ESCROW_AUTO_RELEASE_DAYS environment variable (valid integer MIN..MAX)               -> source "environment"  (fallback ONLY)
//   3. Evidence default INITIAL_EVIDENCE_DAYS                                              -> source "default"
// The default is 1 day (owner decision 2026-12-18). It is flagged `requiresOwnerConfirmation`
// until the owner saves the policy explicitly. `releaseOnBuyerConfirmation` (default OFF) releases the escrow
// as soon as the buyer confirms receipt, for escrows created while it was on.
//
// Existing escrows keep the terms recorded on them (`releaseTerms`); a policy change never rewrites a funded escrow.
import { getEscrowRules } from "./escrowConfiguration.service.js";
import { computeReleasePolicy, validDays } from "../utils/escrowReleaseTerms.js";
export * from "../utils/escrowReleaseTerms.js";


export async function resolveEscrowReleasePolicy() {
  const rules = await getEscrowRules();
  return computeReleasePolicy(rules);
}

/** Terms recorded on a NEW escrow so later policy changes cannot rewrite them. */
export async function buildReleaseTerms(now = new Date()) {
  const p = await resolveEscrowReleasePolicy();
  return { releaseDays: p.releaseDays, releaseOnBuyerConfirmation: p.releaseOnBuyerConfirmation, policyVersion: p.version, source: p.source, recordedAt: now.toISOString() };
}

/** Days that apply to a specific escrow: its own recorded terms first, otherwise the current policy (legacy rows). */
export async function releaseDaysForEscrow(escrow) {
  const own = validDays(escrow?.releaseTerms?.releaseDays);
  if (own !== null) return own;
  return (await resolveEscrowReleasePolicy()).releaseDays;
}

