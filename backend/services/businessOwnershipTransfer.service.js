// CORE PLATFORM: business ownership transfer for garage/workshop and inspection businesses. All state changes happen inside the
// SECURITY DEFINER functions of migration 20261208110000 (row-locked, atomic, append-only history); this layer only authenticates the
// caller's intent (owner, password step-up) and notifies the parties. Nothing here trusts a client-supplied owner id.
import { getSupabase } from "../utils/supabase.js";
import { sendNotification } from "./notification.service.js";
import { logError } from "../utils/logger.js";

const sb = () => getSupabase();
const ERR = {
  BUSINESS_NOT_FOUND: [404, "Business not found."],
  NOT_BUSINESS_OWNER: [403, "Only the current owner of this business can do that."],
  BUSINESS_RESTRICTED: [409, "This business is suspended or restricted, so ownership cannot be transferred right now."],
  OWNER_NOT_ACTIVE: [409, "Your account is not active."],
  RECIPIENT_NOT_ELIGIBLE: [422, "The new owner must have an active personal KAYARD account with a verified email address."],
  UNSUPPORTED_BUSINESS_KIND: [422, "Ownership transfer is available for garage and inspection businesses."],
  TRANSFER_NOT_FOUND: [404, "Transfer request not found."],
  NOT_RECIPIENT: [403, "This transfer request was not made to you."],
  TRANSFER_NOT_PENDING: [409, "This transfer request is no longer open."],
  TRANSFER_EXPIRED: [410, "This transfer request has expired."],
  OWNER_CHANGED: [409, "The business ownership changed after this request was made."],
};
export function mapError(err) {
  const msg = String(err?.message || "");
  const key = Object.keys(ERR).find((k) => msg.includes(k));
  if (key) return Object.assign(new Error(ERR[key][1]), { statusCode: ERR[key][0], code: key });
  if (/duplicate key|bot_one_pending_per_business/.test(msg)) return Object.assign(new Error("There is already an open transfer request for this business."), { statusCode: 409, code: "TRANSFER_ALREADY_OPEN" });
  return err;
}
const rpc = async (name, args) => { const { data, error } = await sb().rpc(name, args); if (error) throw mapError(error); return data; };

export async function initiateTransfer({ ownerId, businessId, toEmail, reason }) {
  const email = String(toEmail || "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw Object.assign(new Error("Enter the new owner's email address."), { statusCode: 400, code: "EMAIL_REQUIRED" });
  const { data: target } = await sb().from("users").select("id,name,email").eq("email", email).maybeSingle();
  // The same answer for "no such account" and "ineligible account" so the endpoint does not enumerate users.
  if (!target) throw mapError(new Error("RECIPIENT_NOT_ELIGIBLE"));
  const id = await rpc("kayard_ownership_transfer_initiate", { p_business: businessId, p_from: ownerId, p_to: target.id, p_reason: reason || null });
  const { data: biz } = await sb().from("inspection_providers").select("company_name").eq("id", businessId).maybeSingle();
  const name = biz?.company_name || "a business";
  await Promise.all([
    sendNotification({ userId: target.id, title: "Business ownership transfer request", message: `You have been asked to become the owner of ${name}. Review and accept it from your account within 7 days. Accepting needs your password.`, type: "system", channels: ["email"] }),
    sendNotification({ userId: ownerId, title: "Ownership transfer requested", message: `You asked ${target.email} to become the owner of ${name}. You stay the owner until they accept.`, type: "system", channels: [] }),
  ]).catch((e) => logError("Ownership transfer notification failed", e));
  return { id, businessId, to: target.email };
}

export async function acceptTransfer({ userId, transferId }) {
  const { data: before } = await sb().from("business_ownership_transfers").select("from_user,business_id").eq("id", transferId).maybeSingle();
  const businessId = await rpc("kayard_ownership_transfer_complete", { p_transfer: transferId, p_actor: userId });
  const { data: biz } = await sb().from("inspection_providers").select("company_name").eq("id", businessId).maybeSingle();
  const name = biz?.company_name || "your business";
  await Promise.all([
    before?.from_user && sendNotification({ userId: before.from_user, title: "Ownership transferred", message: `Ownership of ${name} has been transferred. You no longer have owner access to it.`, type: "system", channels: ["email"] }),
    sendNotification({ userId, title: "You now own a business", message: `You are now the owner of ${name}.`, type: "system", channels: [] }),
  ].filter(Boolean)).catch((e) => logError("Ownership transfer notification failed", e));
  return { businessId };
}

export const declineTransfer = ({ userId, transferId }) => rpc("kayard_ownership_transfer_close", { p_transfer: transferId, p_actor: userId, p_as: "declined" });
export const cancelTransfer = ({ userId, transferId }) => rpc("kayard_ownership_transfer_close", { p_transfer: transferId, p_actor: userId, p_as: "cancelled" });

export async function listMine(userId) {
  const { data, error } = await sb().from("business_ownership_transfers")
    .select("id,business_kind,business_id,from_user,to_user,status,reason,initiated_at,expires_at,responded_at,completed_at")
    .or(`from_user.eq.${userId},to_user.eq.${userId}`).order("initiated_at", { ascending: false }).limit(50);
  if (error) throw error;
  const ids = [...new Set((data || []).map((t) => t.business_id))];
  const { data: biz } = ids.length ? await sb().from("inspection_providers").select("id,company_name").in("id", ids) : { data: [] };
  const names = Object.fromEntries((biz || []).map((b) => [b.id, b.company_name]));
  const now = Date.now();
  return (data || []).map((t) => ({ ...t, status: t.status === "pending" && new Date(t.expires_at).getTime() <= now ? "expired" : t.status, businessName: names[t.business_id] || null, direction: t.from_user === userId ? "outgoing" : "incoming" }));
}

export async function listOwnedBusinesses(userId) {
  const { data, error } = await sb().from("inspection_providers").select("id,company_name,business_type,status,lifecycle_stage").eq("user_id", userId);
  if (error) throw error;
  return (data || []).map((b) => ({ id: b.id, name: b.company_name, kind: b.business_type, status: String(b.lifecycle_stage || b.status || "").toLowerCase() }));
}
