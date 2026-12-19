// backend/utils/commission.js
// PURE commission arithmetic: the single calculation used by escrow creation and reconciliation (owner decision, stage 2).
// Money stays in whole KES (matching the existing escrow.commission / sellerAmount columns); rounding is half-up via Math.round.
export const DEFAULT_COMMISSION_PCT = 5; // the value persisted on the hosted platform_config.dealer_commission
export const MIN_COMMISSION_PCT = 0;
export const MAX_COMMISSION_PCT = 50;

/** A configured percentage is valid only if it is a finite number within bounds. 0 is a valid, deliberate 0%. */
export const validCommissionPct = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= MIN_COMMISSION_PCT && n <= MAX_COMMISSION_PCT ? n : null;
};

export function resolveCommissionPct(config) {
  const configured = validCommissionPct(config?.dealerCommission ?? config?.dealer_commission);
  if (configured !== null) return { pct: configured, source: "configured" };
  return { pct: DEFAULT_COMMISSION_PCT, source: "default" };
}

/** @returns {{commission:number, sellerAmount:number, pct:number}} */
export function computeCommission(amount, pct) {
  const a = Number(amount);
  if (!Number.isFinite(a) || a < 0) throw new Error("Commission amount must be a non-negative number");
  const p = validCommissionPct(pct);
  if (p === null) throw new Error("Commission percentage is invalid");
  const commission = Math.round((a * p) / 100);
  return { commission, sellerAmount: a - commission, pct: p };
}
