// backend/services/commission.service.js — the one place that reads the commission configuration.
import { findOne } from "../db/index.js";
import { resolveCommissionPct, computeCommission } from "../utils/commission.js";

export async function getCommissionPolicy() {
  let config = null;
  try { config = await findOne("platform_config", {}); } catch { /* fall through to the documented default */ }
  return resolveCommissionPct(config);
}

/** Commission for a NEW transaction at the rate in force now. Stored results are never recomputed. */
export async function calculateCommissionForAmount(amount) {
  const { pct } = await getCommissionPolicy();
  return computeCommission(amount, pct);
}
