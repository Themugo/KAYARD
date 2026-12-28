// Personal-account auction grant (owner decision 2026-12-18).
// A personal account (role "user") may run auctions ONLY while an admin / super admin / the owner has switched auctions ON for THAT
// account. The grant is per account, revocable, reason-required and audited. It does NOT replace the per-vehicle safety steps
// (inspection / custody / admin decision, enforced by the database gate kayard_private_seller_gate): it is the first of two locks.
// Fail closed: if the grant cannot be read, the answer is "not granted" (and callers surface 503), never "granted".
// Revoking stops NEW proposals, setups and auction starts. An auction already live runs to completion so bidders are protected.
import { findOne, create, update, findAll, findById } from "../db/index.js";
import { getPersonalAuctionSellingPolicy } from "./personalAuctionPolicy.service.js";
export { validateGrantInput } from "../utils/personalAuctionRules.js";

export const GRANT_STATUS = Object.freeze({ GRANTED: "granted", REVOKED: "revoked" });
export const PERSONAL_AUCTION_NOT_GRANTED = "PERSONAL_AUCTION_NOT_GRANTED";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const unavailable = (cause) => Object.assign(new Error("Auction permission could not be verified. Please try again shortly."), { status: 503, code: "PERSONAL_AUCTION_GRANT_UNAVAILABLE", cause });

/** Pure: is this stored row an active grant? */
export const isActiveGrant = (row) => row?.status === GRANT_STATUS.GRANTED;

export async function getPersonalAuctionGrant(userId) {
  if (!UUID_RE.test(String(userId))) return null;
  try { return (await findOne("personal_auction_grants", { user_id: String(userId) })) || null; } catch (cause) { throw unavailable(cause); }
}

/** True only for an existing, granted row. Throws 503 if the store cannot be read. */
export async function hasPersonalAuctionGrant(userId) {
  return isActiveGrant(await getPersonalAuctionGrant(userId));
}

const eligibleStanding = (owner) => owner && ["user", "individual_seller"].includes(owner.role)
  && owner.status === "approved" && !owner.isBanned && !owner.is_banned
  && !owner.deactivatedAt && !owner.deactivated_at && !owner.deletedAt && !owner.deleted_at
  && (owner.accessState ?? owner.access_state ?? "active") === "active";

export async function getPersonalAuctionAccess(userId) {
  const { enabled: globalEnabled } = await getPersonalAuctionSellingPolicy();
  const individualGranted = await hasPersonalAuctionGrant(userId);
  let owner;
  try { owner = UUID_RE.test(String(userId)) ? await findById("users", String(userId)) : null; }
  catch (cause) { throw unavailable(cause); }
  const eligible = Boolean(eligibleStanding(owner) && (owner.emailVerified === true || owner.email_verified === true));
  return { globalEnabled, individualGranted, eligible, granted: globalEnabled && individualGranted && eligible };
}

/** Both independently controlled locks are required for new selling operations. */
export async function assertPersonalAuctionGranted(userId) {
  const access = await getPersonalAuctionAccess(userId);
  if (!access.globalEnabled) throw Object.assign(new Error("Personal-account auction selling is currently disabled. Fixed-price selling and bidding remain available."), { status: 403, code: "PERSONAL_AUCTION_SELLING_DISABLED" });
  if (!access.individualGranted) throw Object.assign(new Error("Auctions are not switched on for your account. Ask KAYARD.KE to enable auctions for your account; you can still list at a fixed price."), { status: 403, code: PERSONAL_AUCTION_NOT_GRANTED });
  if (!access.eligible) throw Object.assign(new Error("This account is not eligible to sell through auctions."), { status: 403, code: "ACCOUNT_NOT_ELIGIBLE" });
}

/**
 * Grant or revoke. Only personal accounts (role "user") can hold a grant; a dealer already auctions per vehicle and staff accounts never do.
 * Returns { before, after, changed }. Idempotent: repeating the same state changes nothing.
 */
export async function setPersonalAuctionGrant({ targetUser, actorId, enabled, reason, now = new Date() }) {
  if (!targetUser || targetUser.role !== "user") throw Object.assign(new Error("Only a personal account can be given auction access this way."), { status: 409, code: "NOT_A_PERSONAL_ACCOUNT" });
  if (enabled && !eligibleStanding(targetUser)) throw Object.assign(new Error("This account is not in good standing."), { status: 409, code: "ACCOUNT_NOT_ELIGIBLE" });
  const userId = String(targetUser.id ?? targetUser._id);
  const existing = await getPersonalAuctionGrant(userId);
  const before = existing ? existing.status : "none";
  const next = enabled ? GRANT_STATUS.GRANTED : GRANT_STATUS.REVOKED;
  if (before === next || (!existing && !enabled)) return { before, after: before === "none" ? "none" : next, changed: false };
  const history = [...(Array.isArray(existing?.history) ? existing.history : []), { status: next, by: String(actorId), at: now.toISOString(), reason }].slice(-50);
  const row = enabled
    ? { status: next, granted_by: String(actorId), granted_at: now.toISOString(), reason, history }
    : { status: next, revoked_by: String(actorId), revoked_at: now.toISOString(), reason, history };
  try {
    if (existing) await update("personal_auction_grants", existing.id, { ...row, updated_at: now.toISOString() });
    else await create("personal_auction_grants", { user_id: userId, ...row });
  } catch (cause) { throw unavailable(cause); }
  return { before, after: next, changed: true };
}

export async function listPersonalAuctionGrants({ status } = {}) {
  try { return await findAll("personal_auction_grants", { filters: status ? { status } : {}, orderBy: [{ field: "updated_at", ascending: false }], limit: 200 }); } catch (cause) { throw unavailable(cause); }
}

/**
 * Guard for the owner of a vehicle about to be set up / started as an auction: a personal account (role "user") needs the grant;
 * a dealer (own per-vehicle rules) or a platform account is not affected. Throws 403 / 503.
 */
export async function assertOwnerMayAuction(ownerId) {
  let owner;
  try { owner = await findById("users", String(ownerId)); } catch (cause) { throw unavailable(cause); }
  if (!owner) throw unavailable(new Error("Vehicle owner could not be resolved"));
  if (["user", "individual_seller"].includes(owner.role)) await assertPersonalAuctionGranted(ownerId);
}
