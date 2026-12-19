// PURE. Personal accounts do NOT configure per-unit auction rules (owner decision 2026-12-18): KAYARD fixes them.
// The seller supplies only the price, an optional reserve, the dates, the collection place and acceptance of the terms.
// Fixed values below are DEFAULTS pending owner confirmation; the owner can override them in auction_platform_policies.config.personalAuctionRules.
// Dealers are unaffected: they keep full per-unit rule control through auctionSetup.contract.
export const PERSONAL_AUCTION_DEFAULT_RULES = Object.freeze({
  bidIncrement: 5000,
  antiSnipe: true, antiSnipeWindowSeconds: 120, antiSnipeExtensionSeconds: 120, maxExtensions: 3,
  commitmentPercent: 5,            // held by KAYARD, never by the seller (bidSecurityService forces recipient "platform")
  paymentDeadlineHours: 48,
  settlementMode: "escrow",
});

export const PERSONAL_SELLER_FIELDS = Object.freeze(["startingBid", "reservePrice", "startsAt", "endsAt", "collectionLocation", "collectionInstructions", "termsAccepted"]);

/** Reject any field a personal account may not set, so a crafted request cannot smuggle in dealer-only rules. */
export function validatePersonalAuctionInput(input) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, errors: ["body must be an object"] };
  for (const k of Object.keys(input)) if (!PERSONAL_SELLER_FIELDS.includes(k)) errors.push(`${k} is fixed by KAYARD.KE for personal accounts and cannot be set`);
  return { ok: errors.length === 0, errors };
}

/** Build the full per-unit config a personal account's auction runs with: seller inputs + platform-fixed rules. */
export function buildPersonalAuctionConfig(input = {}, overrides = {}) {
  const r = { ...PERSONAL_AUCTION_DEFAULT_RULES, ...(overrides || {}) };
  const reserve = input.reservePrice === undefined || input.reservePrice === null || input.reservePrice === "" ? null : Number(input.reservePrice);
  return {
    currency: "KES",
    startingBid: Number(input.startingBid),
    bidIncrement: r.bidIncrement,
    reservePrice: reserve,
    reserveMode: reserve === null ? "none" : "hard",
    antiSnipe: r.antiSnipe, antiSnipeWindowSeconds: r.antiSnipeWindowSeconds, antiSnipeExtensionSeconds: r.antiSnipeExtensionSeconds, maxExtensions: r.maxExtensions,
    startsAt: input.startsAt || null,
    endsAt: input.endsAt || null,
    timezone: "Africa/Nairobi",
    settlement: { mode: r.settlementMode, paymentMethod: r.settlementMode === "escrow" ? "bank" : "mpesa", escrow: { enabled: r.settlementMode === "escrow" } },
    commitment: { required: true, type: "percent", percent: r.commitmentPercent, amount: 0, refundable: true, recipient: "platform", recipientAccount: "" },
    paymentDeadlineHours: r.paymentDeadlineHours,
    winnerFulfilment: { collectionLocation: String(input.collectionLocation || ""), collectionInstructions: String(input.collectionInstructions || ""), transferDocuments: [], transferOwner: "organizer" },
    termsVersion: "auction-terms-v1",
    termsAccepted: input.termsAccepted === true,
    personalAccountAuction: true,
  };
}

/** Validate an admin write to a personal account's auction grant. */
export function validateGrantInput(input) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, errors: ["body must be an object"] };
  if (typeof input.enabled !== "boolean") errors.push("enabled must be true or false");
  if (typeof input.reason !== "string" || input.reason.trim().length < 5) errors.push("a reason of at least 5 characters is required");
  for (const k of Object.keys(input)) if (!["enabled", "reason"].includes(k)) errors.push(`unknown field: ${k}`);
  return { ok: errors.length === 0, errors, value: errors.length ? null : { enabled: input.enabled, reason: input.reason.trim() } };
}

