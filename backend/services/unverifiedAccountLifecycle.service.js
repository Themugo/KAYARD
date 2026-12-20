// Unverified-account lifecycle: an account whose email was never verified (typo, bounced mail, abandoned signup) is removed after a
// short window so the person can register again, and never counts as a real user meanwhile. All destructive work happens inside the
// database function kayard_purge_unverified_account (one transaction, refuses anything with real data). See
// supabase/migrations/20261214100000_unverified_account_lifecycle.sql.
import { logInfo, logWarn, logError } from "../utils/logger.js";

export const DEFAULT_TTL_HOURS = 6;
export const MIN_TTL_HOURS = 1;
export const SWEEP_INTERVAL_MS = 15 * 60 * 1000;
// Self-registered roles that can be unverified. Staff / owner roles are never touched.
export const PURGEABLE_ROLES = ["user", "dealer"];
// Hard bounces and invalid/blocked addresses mean the mail can never land, so these mark the account; soft bounces do not.
export const BOUNCE_EVENTS = new Set(["hardbounce", "invalid", "blocked", "error"]);

export const resolveTtlHours = (raw = process.env.UNVERIFIED_ACCOUNT_TTL_HOURS) => {
  const n = Number(raw);
  return Number.isFinite(n) && n >= MIN_TTL_HOURS ? Math.floor(n) : DEFAULT_TTL_HOURS;
};

// Every role that is NOT a self-registered public account. Staff / owner accounts are always counted, verified or not.
export const NON_PURGEABLE_ROLES = ["ghost_checker", "moderator", "ad_manager", "marketing", "escrow_officer", "technical_support", "hr", "accounts", "admin", "superadmin", "webhoist"];

// Filter (model wrapper dialect: one $or with equality / $in only) that leaves out unverified self-registered accounts.
export const verifiedAccountsFilter = () => ({
  $or: [{ emailVerified: true }, { role: { $in: NON_PURGEABLE_ROLES } }],
});
// Merge into a count filter. The wrapper supports a single $or, so a filter that already has one cannot be combined: fail loudly.
export const withVerifiedOnly = (filter = {}) => {
  if (filter && (filter.$or || filter.$and)) throw new Error("withVerifiedOnly cannot combine with an existing $or/$and");
  return { ...(filter || {}), ...verifiedAccountsFilter() };
};

const sb = async (client) => client || (await import("../utils/supabase.js")).getSupabase();

export async function markEmailBounced(email, reason, client) {
  if (!email) return 0;
  const { data, error } = await (await sb(client)).rpc("kayard_mark_email_bounced", { p_email: String(email), p_reason: reason || "bounced" });
  if (error) { logWarn("Could not record email bounce", { code: error.code }); return 0; }
  return Number(data) || 0;
}

export async function listUnverifiedAccounts({ ttlHours = resolveTtlHours(), limit = 200, client } = {}) {
  const { data, error } = await (await sb(client)).rpc("kayard_unverified_candidates", { p_ttl_hours: ttlHours, p_limit: limit });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data || [];
}

export async function purgeUnverifiedAccount(userId, { actorId = null, reason = "admin_removed_unverified", client } = {}) {
  const { data, error } = await (await sb(client)).rpc("kayard_purge_unverified_account", {
    p_user: userId, p_actor: actorId, p_reason: reason, p_min_age: "0 hours",
  });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data || { purged: false, reason: "UNKNOWN" };
}

export async function runUnverifiedSweep({ ttlHours = resolveTtlHours(), limit = 200, client } = {}) {
  const { data, error } = await (await sb(client)).rpc("kayard_purge_expired_unverified_accounts", { p_ttl_hours: ttlHours, p_limit: limit });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  if (data?.purged) logInfo("Unverified accounts removed", { purged: data.purged, skipped: data.skipped, ttlHours });
  return data;
}

let handle = null;
export function startUnverifiedAccountCron() {
  if (process.env.UNVERIFIED_ACCOUNT_CLEANUP_ENABLED === "false") { logInfo("Unverified-account cleanup disabled"); return null; }
  const run = async () => {
    try { await runUnverifiedSweep(); }
    catch (e) {
      // Until the lifecycle migration is applied the function is missing: say so once per sweep instead of crashing.
      logWarn("Unverified-account sweep skipped", { code: e.code, message: e.message });
    }
  };
  setTimeout(run, 30_000).unref?.();
  handle = setInterval(run, SWEEP_INTERVAL_MS);
  handle.unref?.();
  logInfo("Unverified-account cleanup started", { ttlHours: resolveTtlHours() });
  return handle;
}
export const stopUnverifiedAccountCron = () => { if (handle) clearInterval(handle); handle = null; };
export default { runUnverifiedSweep, listUnverifiedAccounts, purgeUnverifiedAccount, markEmailBounced, startUnverifiedAccountCron };
