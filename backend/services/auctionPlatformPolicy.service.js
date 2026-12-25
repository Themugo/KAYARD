import { findOne, create, update } from "../db/index.js";

export const DEFAULT_AUCTION_PLATFORM_POLICY = {
  allowedSettlementModes: ["direct", "escrow"],
  allowDealerReaward: true,
  allowDealerCustomDefaultRules: true,
  allowDealerCustomCollectionRules: true,
  allowDealerCustomCancellationRules: true,
  minPaymentDeadlineHours: 1,
  maxPaymentDeadlineHours: 168,
  bidConfirmationFeeKes: 1,
  allowCommitmentOnlyDealerAuctions: false,
  highValueBidThresholdKes: 5000000,
  highValueDepositKes: 50000,
  commitmentCreditTowardWinningPayment: true,
  nonWinnerCommitmentRefundRequired: true,
  // KAYARD.KE's charge to the DEALER for a successful (sold) auction. 0 = not charging yet; the owner sets the rate in the admin
  // policy. successFeeMinKes / successFeeMaxKes clamp the fee (max 0 = no cap). Never charged to bidders.
  successFeePercent: 0,
  successFeeMinKes: 0,
  successFeeMaxKes: 0,
};

export async function getAuctionPlatformPolicy() {
  const row = await findOne("auction_platform_policies", { id: 1 });
  return { ...DEFAULT_AUCTION_PLATFORM_POLICY, ...(row?.config || {}) };
}

export function enforceAuctionPlatformPolicy(config, policy) {
  const errors = [];
  const settlementMode = config?.settlement?.mode || "direct";
  if (config?.biddingMode === "commitment_only") {
    if (policy.allowCommitmentOnlyDealerAuctions !== true || process.env.AUCTION_COMMITMENT_ONLY_CERTIFIED !== "true") errors.push("Commitment-only auctions are not yet enabled and certified.");
    if (config.commitment?.required !== true) errors.push("Commitment-only auctions require a deposit.");
    if (policy.nonWinnerCommitmentRefundRequired !== false && config.commitment?.refundable === false) errors.push("Platform policy requires non-winner commitment refunds.");
  }
  if (!policy.allowedSettlementModes.includes(settlementMode)) {
    errors.push(`Settlement mode '${settlementMode}' is not enabled by KAYARD.KE for this platform.`);
  }
  if (settlementMode === "escrow" && config?.settlement?.escrow?.enabled !== true) {
    errors.push("Escrow settlement must explicitly be enabled when escrow mode is selected.");
  }
  if (settlementMode === "direct" && config?.settlement?.escrow?.enabled === true) {
    errors.push("Escrow cannot be enabled when direct settlement is selected.");
  }
  const deadline = Number(config?.paymentDeadlineHours);
  if (deadline < Number(policy.minPaymentDeadlineHours) || deadline > Number(policy.maxPaymentDeadlineHours)) {
    errors.push(`Winner payment deadline must be between ${policy.minPaymentDeadlineHours} and ${policy.maxPaymentDeadlineHours} hours under KAYARD.KE policy.`);
  }
  if (config?.defaultRules?.reawardEnabled && !policy.allowDealerReaward) {
    errors.push("KAYARD.KE has disabled dealer re-award for this platform.");
  }
  if (config?.defaultRules && !policy.allowDealerCustomDefaultRules) {
    errors.push("Dealer custom default rules are disabled by KAYARD.KE.");
  }
  if (config?.winnerFulfilment && !policy.allowDealerCustomCollectionRules) {
    errors.push("Dealer custom collection rules are disabled by KAYARD.KE.");
  }
  if (config?.cancellationRules && !policy.allowDealerCustomCancellationRules) {
    errors.push("Dealer custom cancellation rules are disabled by KAYARD.KE.");
  }
  return errors;
}

export async function getDealerAuctionCapabilities() {
  const policy = await getAuctionPlatformPolicy();
  return {
    settlementModes: policy.allowedSettlementModes,
    commitmentOnlyEnabled: policy.allowCommitmentOnlyDealerAuctions === true && process.env.AUCTION_COMMITMENT_ONLY_CERTIFIED === "true",
    escrowOptional: policy.allowedSettlementModes.includes("escrow") && policy.allowedSettlementModes.includes("direct"),
    allowDealerReaward: Boolean(policy.allowDealerReaward),
    allowDealerCustomDefaultRules: Boolean(policy.allowDealerCustomDefaultRules),
    allowDealerCustomCollectionRules: Boolean(policy.allowDealerCustomCollectionRules),
    allowDealerCustomCancellationRules: Boolean(policy.allowDealerCustomCancellationRules),
    paymentDeadlineHours: {
      min: Number(policy.minPaymentDeadlineHours),
      max: Number(policy.maxPaymentDeadlineHours),
    },
    commitmentCreditTowardWinningPayment: policy.commitmentCreditTowardWinningPayment !== false,
    nonWinnerCommitmentRefundRequired: policy.nonWinnerCommitmentRefundRequired !== false,
  };
}

export async function setAuctionPlatformPolicy({ config, actorId }) {
  const normalized = { ...DEFAULT_AUCTION_PLATFORM_POLICY, ...config };
  if (!Array.isArray(normalized.allowedSettlementModes) || normalized.allowedSettlementModes.some((m) => !["direct", "escrow"].includes(m))) {
    throw Object.assign(new Error("Invalid allowed settlement modes"), { status: 400 });
  }
  if (Number(normalized.minPaymentDeadlineHours) <= 0 || Number(normalized.maxPaymentDeadlineHours) < Number(normalized.minPaymentDeadlineHours) || Number(normalized.maxPaymentDeadlineHours) > 168) {
    throw Object.assign(new Error("Invalid platform payment deadline bounds"), { status: 400 });
  }
  for (const key of ["commitmentCreditTowardWinningPayment", "nonWinnerCommitmentRefundRequired", "allowCommitmentOnlyDealerAuctions"]) {
    if (typeof normalized[key] !== "boolean") {
      throw Object.assign(new Error(`Invalid auction platform policy: ${key} must be boolean`), { status: 400 });
    }
  }
  const pct = Number(normalized.successFeePercent), min = Number(normalized.successFeeMinKes), max = Number(normalized.successFeeMaxKes);
  if (![pct, min, max].every(Number.isFinite) || pct < 0 || pct > 20 || min < 0 || max < 0 || (max > 0 && max < min)) {
    throw Object.assign(new Error("Invalid success fee: percent must be 0-20, minimum/maximum must be 0 or more, and maximum (when set) cannot be below the minimum"), { status: 400 });
  }
  const existing = await findOne("auction_platform_policies", { id: 1 });
  const payload = { id: 1, config: normalized, updated_by: actorId, updated_at: new Date().toISOString() };
  return existing ? update("auction_platform_policies", 1, payload) : create("auction_platform_policies", payload);
}
