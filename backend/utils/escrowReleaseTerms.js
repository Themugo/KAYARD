// backend/utils/escrowReleaseTerms.js
// PURE helpers for the escrow release policy (no imports, so cron and tests can use them without the config/db chain).
export const MIN_RELEASE_DAYS = 1;
export const MAX_RELEASE_DAYS = 90;
export const INITIAL_EVIDENCE_DAYS = 1; // owner decision 2026-12-18: 1 day, not 3

export const validDays = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isInteger(n) && n >= MIN_RELEASE_DAYS && n <= MAX_RELEASE_DAYS ? n : null;
};

/** Pure: decide the effective policy from the persisted rules and the environment. */
export function computeReleasePolicy(rules, env = process.env) {
  const persisted = validDays(rules?.releaseDays);
  const persistedInvalid = rules?.releaseDays !== undefined && rules?.releaseDays !== null && persisted === null;
  let days, source;
  if (persisted !== null) { days = persisted; source = "persisted"; }
  else if (validDays(env.ESCROW_AUTO_RELEASE_DAYS) !== null) { days = validDays(env.ESCROW_AUTO_RELEASE_DAYS); source = "environment"; }
  else { days = INITIAL_EVIDENCE_DAYS; source = "default"; }
  const releaseOnBuyerConfirmation = rules?.releaseOnBuyerConfirmation === true; // strict: only an explicit true switches it on
  return {
    releaseDays: days,
    releaseOnBuyerConfirmation,
    source,
    version: `escrow-release/v1/${source}/${days}${releaseOnBuyerConfirmation ? "/on-confirm" : ""}`,
    requiresOwnerConfirmation: source !== "persisted" || persistedInvalid,
    persistedInvalid,
  };
}

/** Validate an owner/admin write. Rejects anything unsafe instead of coercing it. At least one of releaseDays / releaseOnBuyerConfirmation is required. */
export function validateReleasePolicyInput(input) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, errors: ["body must be an object"] };
  const hasDays = input.releaseDays !== undefined;
  const hasSwitch = input.releaseOnBuyerConfirmation !== undefined;
  if (!hasDays && !hasSwitch) errors.push("releaseDays or releaseOnBuyerConfirmation is required");
  if (hasDays) {
    const raw = input.releaseDays;
    if (typeof raw !== "number" || !Number.isInteger(raw) || raw < MIN_RELEASE_DAYS || raw > MAX_RELEASE_DAYS) {
      errors.push(`releaseDays must be a whole number from ${MIN_RELEASE_DAYS} to ${MAX_RELEASE_DAYS}`);
    }
  }
  if (hasSwitch && typeof input.releaseOnBuyerConfirmation !== "boolean") errors.push("releaseOnBuyerConfirmation must be true or false");
  for (const k of Object.keys(input)) if (!["releaseDays", "releaseOnBuyerConfirmation", "reason"].includes(k)) errors.push(`unknown field: ${k}`);
  if (typeof input.reason !== "string" || input.reason.trim().length < 5) errors.push("a reason of at least 5 characters is required");
  const value = {};
  if (hasDays) value.releaseDays = input.releaseDays;
  if (hasSwitch) value.releaseOnBuyerConfirmation = input.releaseOnBuyerConfirmation;
  value.reason = typeof input.reason === "string" ? input.reason.trim() : "";
  return { ok: errors.length === 0, errors, value: errors.length ? null : value };
}

/** Does THIS escrow release when the buyer confirms? Only its own recorded terms count; legacy escrows never do. */
export const releasesOnBuyerConfirmation = (escrow) => escrow?.releaseTerms?.releaseOnBuyerConfirmation === true;

/**
 * Pure: when a FUNDED escrow becomes eligible for auto-release.
 * Order: the eligibility timestamp recorded at funding; else (funded|created) + the escrow's own recorded days; else + current policy days.
 */
export function escrowDueAt(escrow, policyDays) {
  const recorded = escrow?.autoReleaseEligibleAt ? new Date(escrow.autoReleaseEligibleAt) : null;
  if (recorded && !Number.isNaN(recorded.getTime())) return recorded;
  const base = new Date(escrow?.fundedAt || escrow?.createdAt || 0);
  const days = validDays(escrow?.releaseTerms?.releaseDays) ?? policyDays;
  return new Date(base.getTime() + days * 86_400_000);
}
