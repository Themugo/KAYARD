// Pure dealer-fee policy contract. Existing legacy percentages are NOT an
// approval of the new basis: the new policy defaults inactive.
export const DEFAULT_FEE_POLICY = Object.freeze({
  successFeeMode: "above_reserve",
  successFeeActive: false,
  successFeePercent: 0,
  successFeeFixedKes: 0,
  successFeeMinKes: 0,
  successFeeMaxKes: 0,
  successFeeEffectiveAt: null,
  successFeePolicyVersion: 0,
  successFeePolicyReason: null,
});

export const FEE_POLICY_FIELDS = ["successFeeMode", "successFeeActive", "successFeePercent", "successFeeFixedKes", "successFeeMinKes", "successFeeMaxKes", "successFeeEffectiveAt"];

export function normalizeFeePolicy(config, previous) {
  const next = { ...DEFAULT_FEE_POLICY, ...config };
  const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
  if (!["above_reserve", "fixed"].includes(next.successFeeMode) || typeof next.successFeeActive !== "boolean") fail("Invalid dealer auction fee mode or active state");
  for (const k of ["successFeePercent", "successFeeFixedKes", "successFeeMinKes", "successFeeMaxKes"]) {
    if (next[k] === "" || next[k] === null || typeof next[k] === "boolean" || !Number.isFinite(Number(next[k])) || Number(next[k]) < 0) fail("Invalid dealer fee amount or rate");
    next[k] = Number(next[k]);
  }
  if (next.successFeePercent > 20 || !["successFeeFixedKes", "successFeeMinKes", "successFeeMaxKes"].every(k=>Number.isSafeInteger(next[k]))) fail("Percentage must be 0–20; fixed/minimum/maximum fees must be whole KES");
  if (next.successFeeMaxKes > 0 && next.successFeeMaxKes < next.successFeeMinKes) fail("Maximum fee must not be below minimum");
  if (next.successFeeEffectiveAt != null) {
    const ms = Date.parse(next.successFeeEffectiveAt);
    if (!Number.isFinite(ms)) fail("Invalid fee effective date");
    next.successFeeEffectiveAt = new Date(ms).toISOString();
  }
  if (next.successFeeActive && (!next.successFeeEffectiveAt || (next.successFeeMode === "fixed" ? next.successFeeFixedKes <= 0 : next.successFeePercent <= 0))) fail("An active fee requires an effective date and a positive rate or fixed fee");
  const prior = { ...DEFAULT_FEE_POLICY, ...previous };
  for (const k of ["successFeePercent", "successFeeFixedKes", "successFeeMinKes", "successFeeMaxKes"]) prior[k] = Number(prior[k]);
  if (prior.successFeeEffectiveAt && Number.isFinite(Date.parse(prior.successFeeEffectiveAt))) prior.successFeeEffectiveAt = new Date(prior.successFeeEffectiveAt).toISOString();
  const changed = FEE_POLICY_FIELDS.some(k=>next[k] !== prior[k]);
  const reason = String(config.feeChangeReason || "").trim();
  if (changed && Number(config.successFeePolicyVersion) !== Number(prior.successFeePolicyVersion || 0)) throw Object.assign(new Error("Auction fee policy changed; reload before saving."), { status: 409 });
  if (changed && (reason.length < 5 || reason.length > 500)) fail("A 5–500 character reason is required for fee policy changes");
  next.successFeePolicyVersion = Number(prior.successFeePolicyVersion || 0) + (changed ? 1 : 0);
  next.successFeePolicyReason = changed ? reason : prior.successFeePolicyReason;
  return Object.fromEntries(Object.keys(DEFAULT_FEE_POLICY).map(k=>[k,next[k]]));
}

export function computeSuccessFee(winningAmount, policy, reservePrice = null, at = Date.now()) {
  const amount = Number(winningAmount);
  if (!Number.isSafeInteger(amount) || amount <= 0 || policy?.successFeeActive !== true || !policy.successFeeEffectiveAt || !(Date.parse(policy.successFeeEffectiveAt) <= at)) return 0;
  let fee;
  if (policy.successFeeMode === "fixed") fee = Number(policy.successFeeFixedKes);
  else if (policy.successFeeMode === "above_reserve") {
    const reserve = Number(reservePrice);
    const rate = Number(policy.successFeePercent);
    if (!Number.isSafeInteger(reserve) || reserve <= 0 || !Number.isFinite(rate) || rate <= 0 || rate > 20) return 0;
    // No surplus means no percentage fee, even when a minimum is configured.
    const basis = Math.max(amount - reserve, 0);
    if (!basis) return 0;
    fee = Math.round(basis * rate / 100);
  } else return 0;
  if (!Number.isFinite(fee) || fee <= 0) return 0;
  const min = Number(policy.successFeeMinKes || 0), max = Number(policy.successFeeMaxKes || 0);
  if (min > 0) fee = Math.max(min, fee);
  if (max > 0) fee = Math.min(max, fee);
  return Math.max(0, Math.round(fee));
}
