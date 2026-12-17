// KAYARD.KE's success fee: charged to the DEALER (the organiser) for an auction that ends in a sale, to fund platform maintenance and technology.
// It is a ledger of what the dealer owes KAYARD.KE, nothing more: it never touches a bidder's money or the winner's payment, and it is not
// collected automatically. An admin marks it paid, waives it, or voids it (for example when the winner defaults and the sale collapses).
import { findOne, findAll, findById, create, update } from "../db/index.js";
import { getAuctionPlatformPolicy } from "./auctionPlatformPolicy.service.js";
import { notifyDealership } from "./dealershipNotifications.service.js";
import { emitCommunication, COMMUNICATION_EVENTS } from "./communicationEvents.service.js";
import { logWarn } from "../utils/logger.js";

const FEE_STATUSES = ["accrued", "paid", "waived", "void"];

/** Whole-KES fee for a winning amount under the policy: percent of the price, raised to the minimum, capped at the maximum (0 = no cap). */
export function computeSuccessFee(winningAmount, policy) {
  const amount = Number(winningAmount);
  const pct = Number(policy?.successFeePercent || 0);
  if (!Number.isFinite(amount) || amount <= 0 || !(pct > 0)) return 0;
  let fee = Math.round((amount * pct) / 100);
  const min = Number(policy?.successFeeMinKes || 0), max = Number(policy?.successFeeMaxKes || 0);
  if (min > 0 && fee < min) fee = min;
  if (max > 0 && fee > max) fee = max;
  return Math.max(0, Math.round(fee));
}

const publicFee = (r) => r && ({
  id: r.id, auctionId: r.carId || r.car_id, outcomeId: r.outcomeId || r.outcome_id, dealerId: r.dealerId || r.dealer_id,
  winningAmount: Number(r.winningAmount ?? r.winning_amount ?? 0), ratePercent: Number(r.ratePercent ?? r.rate_percent ?? 0),
  feeAmount: Number(r.feeAmount ?? r.fee_amount ?? 0), status: r.status, note: r.note || null,
  createdAt: r.createdAt || r.created_at || null, settledAt: r.settledAt || r.settled_at || null,
});

/** Idempotent: one fee per outcome. Only dealer-organised sales are charged (private sellers cannot run auctions yet). */
export async function accrueSuccessFee({ outcome }) {
  try {
    if (!outcome?.id || ["no_sale", "cancelled", "defaulted", "reaward_pending"].includes(outcome.status) || (!outcome.winnerUserId && !outcome.winner_user_id)) return null;
    const dealerId = outcome.organizerId || outcome.organizer_id;
    const amount = Number(outcome.winningAmount ?? outcome.winning_amount ?? 0);
    const policy = await getAuctionPlatformPolicy();
    const fee = computeSuccessFee(amount, policy);
    if (!dealerId || fee <= 0) return null;
    const organiser = await findById("users", dealerId);
    if (!organiser || organiser.role !== "dealer") return null;
    const existing = await findOne("auction_platform_fees", { outcome_id: outcome.id });
    if (existing && existing.status !== "void") return publicFee(existing);
    if (existing) { // a voided fee (winner defaulted) is re-opened at the NEW winning amount when the vehicle is re-awarded and sold
      const reopened = await update("auction_platform_fees", existing.id, { winning_amount: amount, rate_percent: Number(policy.successFeePercent), fee_amount: fee, status: "accrued", note: "re-awarded", settled_at: null });
      return publicFee(reopened);
    }
    const row = await create("auction_platform_fees", {
      outcome_id: outcome.id, car_id: outcome.carId || outcome.car_id, dealer_id: dealerId,
      winning_amount: amount, rate_percent: Number(policy.successFeePercent), fee_amount: fee, status: "accrued",
    });
    const title = "Auction sold: KAYARD.KE success fee recorded";
    const message = `Your auction ended with a winning bid of KES ${amount.toLocaleString("en-KE")}. The KAYARD.KE success fee is KES ${fee.toLocaleString("en-KE")} (${Number(policy.successFeePercent)}%). Open Auction money in your dealer area for the statement.`;
    await emitCommunication({ userId: dealerId, eventType: COMMUNICATION_EVENTS.AUCTION_FEE_ACCRUED, title, message, channels: ["in_app", "email"], metadata: { carId: String(outcome.carId || outcome.car_id), eventId: `fee-${outcome.id}-${fee}`, link: "/dealer/auction-money" } }).catch(() => {});
    await notifyDealership(dealerId, { permission: "canViewEarnings", title, message, type: "auction", link: "/dealer/auction-money", skipOwner: true });
    return publicFee(row);
  } catch (err) {
    logWarn("Success fee accrual failed", { error: err?.message, outcomeId: outcome?.id });
    return null;
  }
}

export async function listDealerFees(dealerId) {
  const rows = await findAll("auction_platform_fees", { filters: { dealer_id: dealerId }, limit: 200 });
  const fees = (rows || []).map(publicFee).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const sum = (st) => fees.filter((f) => f.status === st).reduce((t, f) => t + f.feeAmount, 0);
  return { fees, totals: { owed: sum("accrued"), paid: sum("paid"), waived: sum("waived") } };
}

export async function listAllFees({ status } = {}) {
  const rows = await findAll("auction_platform_fees", { filters: status && FEE_STATUSES.includes(status) ? { status } : {}, limit: 500 });
  return (rows || []).map(publicFee);
}

/** Admin transition. Only an accrued fee can move; a settled fee is final so the books stay honest. */
export async function setFeeStatus({ feeId, status, note = null }) {
  if (!["paid", "waived", "void"].includes(status)) throw Object.assign(new Error("status must be paid, waived or void"), { status: 422 });
  const row = await findById("auction_platform_fees", feeId);
  if (!row) throw Object.assign(new Error("Fee not found"), { status: 404 });
  if (row.status !== "accrued") throw Object.assign(new Error(`Fee is already ${row.status}`), { status: 409 });
  return publicFee(await update("auction_platform_fees", feeId, { status, note: note ? String(note).slice(0, 300) : null, settled_at: new Date().toISOString() }));
}

/** When a sale collapses (winner defaults) the fee is voided automatically; harmless when none exists. */
export async function voidFeeForOutcome(outcomeId, reason = "sale_not_completed") {
  try {
    const row = await findOne("auction_platform_fees", { outcome_id: outcomeId });
    if (row && row.status === "accrued") await update("auction_platform_fees", row.id, { status: "void", note: reason, settled_at: new Date().toISOString() });
  } catch (err) { logWarn("Success fee void failed", { error: err?.message, outcomeId }); }
}
