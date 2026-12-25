// Refunds of commitments that a bidder paid STRAIGHT TO A DEALER (custody = 'dealer'). KAYARD.KE never holds that money, so the flow is:
//   auction ends, bidder did not win  ->  hold becomes `refund_pending`
//   bidder presses "Request refund"   ->  the dealer is notified (in-app + e-mail) with the amount and the number the bidder paid from
//   dealer sends the money themselves ->  dealer records method + reference  ->  the bidder is notified and the hold is `refunded`
// Money held by KAYARD.KE (private sellers, or dealers without a verified account) keeps using the wallet refund in auctionWallet.service.js.
import { findById, findAll } from "../db/index.js";
import { getSupabase } from "../utils/supabase.js";
import { bidderNumber } from "../utils/bidderIdentity.js";
import { emitCommunication, COMMUNICATION_EVENTS } from "./communicationEvents.service.js";
import { notifyDealership } from "./dealershipNotifications.service.js";

const METHODS = ["mpesa", "bank", "cash", "other"];
const money = (n) => `KES ${Number(n || 0).toLocaleString("en-KE")}`;

const rpc = async (name, args) => {
  const { data, error } = await getSupabase().rpc(name, args);
  if (error) {
    const known = /does not belong|held by KAYARD|not awaiting|not found|method|reference/i.test(error.message || "");
    throw Object.assign(new Error(error.message), { status: known ? 409 : 500 });
  }
  return data;
};

/** Bidder: ask the dealer for the refund of this auction's commitment. Idempotent (a second press changes nothing and does not re-notify). */
export async function requestDealerRefund({ auctionId, userId, holdType = "commitment" }) {
  if (!["commitment","high_value_deposit"].includes(holdType)) throw Object.assign(new Error("Invalid deposit type"),{status:422});
  const holds = await findAll("auction_security_holds", { filters: { auction_id: auctionId, bidder_id: userId, hold_type: holdType }, limit: 10 });
  const hold = (holds || []).find((h) => h.status === "refund_pending") || (holds || []).find((h) => h.status === "refunded");
  if (!hold) throw Object.assign(new Error("There is no refundable commitment for you on this auction yet"), { status: 404 });
  const result = await rpc("kayard_auction_request_refund_atomic", { p_hold_id: hold.id, p_user_id: userId });
  if (!result.idempotent) {
    const car = await findById("cars", auctionId).catch(() => null);
    const alias = bidderNumber(userId, auctionId);
    await emitCommunication({
      userId: result.dealer_id,
      eventType: COMMUNICATION_EVENTS.AUCTION_REFUND_REQUESTED,
      title: "Commitment refund requested",
      message: `Bidder ${alias} did not win ${car?.title || "your auction"} and has requested a refund of ${money(result.amount)}. Open Auction money in your dealer area to see the number to refund and to record the refund once sent.`,
      channels: ["in_app", "email"],
      metadata: { carId: String(auctionId), holdId: String(hold.id), eventId: `refund-requested-${hold.id}`, link: "/dealer/auction-money" },
    }).catch(() => {});
    await notifyDealership(result.dealer_id, { permission: "canViewEarnings", title: "Refund requested", message: `Bidder ${alias} requested a ${money(result.amount)} commitment refund.`, type: "auction", link: "/dealer/auction-money", skipOwner: true }).catch(() => {});
    await emitCommunication({
      userId, eventType: COMMUNICATION_EVENTS.AUCTION_REFUND_REQUESTED, title: "Refund request sent",
      message: `Your refund request for ${money(result.amount)} was sent to the dealer. You will be notified as soon as they record the refund.`,
      channels: ["in_app"], metadata: { carId: String(auctionId), eventId: `refund-request-sent-${hold.id}` },
    }).catch(() => {});
  }
  return { holdId: hold.id, amount: Number(result.amount), status: result.status, requestedAt: result.requested_at, idempotent: Boolean(result.idempotent) };
}

/** Dealer: every dealer-held commitment on THEIR auctions that is owed or already refunded. The paying number is shown only once requested. */
export async function listDealerRefunds(dealerId) {
  const sb = getSupabase();
  const { data, error } = await sb.from("auction_security_holds")
    .select("id,auction_id,bidder_id,hold_type,amount,status,refund_requested_at,refund_method,external_refund_reference,refund_marked_at,payment_transaction_id,created_at,cars!inner(title,dealer_id)")
    .eq("cars.dealer_id", dealerId).eq("custody", "dealer").in("status", ["refund_pending", "refunded"]).order("created_at", { ascending: false }).limit(300);
  if (error) throw error;
  const rows = data || [];
  const payIds = rows.filter((r) => r.refund_requested_at && r.payment_transaction_id).map((r) => r.payment_transaction_id);
  const phones = new Map();
  if (payIds.length) {
    const { data: pays } = await sb.from("payments").select("id,phone").in("id", payIds);
    for (const p of pays || []) phones.set(String(p.id), p.phone || null);
  }
  const refunds = rows.map((r) => ({
    holdId: r.id, holdType: r.hold_type, auctionId: r.auction_id, vehicle: r.cars?.title || "Vehicle", bidder: bidderNumber(r.bidder_id, r.auction_id),
    amount: Number(r.amount), status: r.status === "refunded" ? "refunded" : r.refund_requested_at ? "requested" : "owed",
    requestedAt: r.refund_requested_at || null, payBackTo: r.refund_requested_at && r.status !== "refunded" ? (phones.get(String(r.payment_transaction_id)) || null) : null,
    method: r.refund_method || null, reference: r.external_refund_reference || null, refundedAt: r.refund_marked_at || null,
  }));
  const sum = (st) => refunds.filter((x) => x.status === st).reduce((t, x) => t + x.amount, 0);
  return { refunds, totals: { owed: sum("owed") + sum("requested"), requested: sum("requested"), refunded: sum("refunded") } };
}

/** Dealer: record that the refund was sent. Only the organising dealer, only for their own auction, only once. */
export async function markDealerRefunded({ holdId, dealerId, method, reference }) {
  if (!METHODS.includes(method)) throw Object.assign(new Error(`method must be one of ${METHODS.join(", ")}`), { status: 422 });
  const ref = String(reference || "").trim();
  if (ref.length < 4 || ref.length > 80) throw Object.assign(new Error("Enter the refund reference (for example the M-Pesa code), 4-80 characters"), { status: 422 });
  const result = await rpc("kayard_dealer_mark_hold_refunded_atomic", { p_hold_id: holdId, p_dealer_id: dealerId, p_method: method, p_reference: ref });
  if (!result.idempotent) {
    const car = await findById("cars", result.auction_id).catch(() => null);
    await emitCommunication({
      userId: result.bidder_id,
      eventType: COMMUNICATION_EVENTS.AUCTION_REFUND_SENT,
      title: "Your commitment refund was sent",
      message: `The dealer has refunded your ${money(result.amount)} commitment for ${car?.title || "the auction"} via ${method.toUpperCase()} (reference ${ref}). If you have not received it, contact the dealer or KAYARD.KE support.`,
      channels: ["in_app", "email", "sms"],
      metadata: { carId: String(result.auction_id), holdId: String(holdId), eventId: `refund-sent-${holdId}` },
    }).catch(() => {});
  }
  return { holdId, amount: Number(result.amount), status: "refunded", idempotent: Boolean(result.idempotent) };
}
