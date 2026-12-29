// KAYARD.KE's success fee: charged to the DEALER (the organiser) for an auction that ends in a sale, to fund platform maintenance and technology.
// It is a ledger of what the dealer owes KAYARD.KE, nothing more: it never touches a bidder's money or the winner's payment, and it is not
// collected automatically. An admin marks it paid, waives it, or voids it (for example when the winner defaults and the sale collapses).
import { findOne, findAll, findById } from "../db/index.js";
import * as db from "../db/index.js";
export { computeSuccessFee } from "./auctionFeePolicy.js";
import { emitCommunication, COMMUNICATION_EVENTS } from "./communicationEvents.service.js";
import { logWarn } from "../utils/logger.js";

const FEE_STATUSES = ["accrued", "paid", "waived", "void"];

const publicFee = (r) => r && ({
  id: r.id, auctionId: r.carId || r.car_id, outcomeId: r.outcomeId || r.outcome_id, dealerId: r.dealerId || r.dealer_id,
  winningAmount: Number(r.winningAmount ?? r.winning_amount ?? 0), ratePercent: Number(r.ratePercent ?? r.rate_percent ?? 0),
  calculation: r.calculationSnapshot || r.calculation_snapshot || null,
  feeAmount: Number(r.feeAmount ?? r.fee_amount ?? 0), status: r.status, note: r.note || null,
  createdAt: r.createdAt || r.created_at || null, settledAt: r.settledAt || r.settled_at || null,
});

/** Ledger accrual is atomic with the completed outcome in PostgreSQL.
 * This service only reads its result and emits idempotent communications. */
export async function accrueSuccessFee({ outcome }) {
  try {
    if (!outcome?.id || outcome.status !== "completed") return null;
    const persisted = await findById("auction_outcomes", outcome.id);
    if (persisted?.status !== "completed") return null;
    const row = await findOne("auction_platform_fees", { outcome_id: outcome.id });
    if (!row || row.status !== "accrued") return null;
    const f = publicFee(row);
    const title = "Auction completed: KAYARD.KE dealer fee recorded";
    const message = `The completed sale has a KAYARD.KE dealer fee of KES ${f.feeAmount.toLocaleString("en-KE")}. This liability is separate from the buyer's funds. Open Auction money for the statement.`;
    await emitCommunication({ userId: f.dealerId, eventType: COMMUNICATION_EVENTS.AUCTION_FEE_ACCRUED, title, message, channels: ["in_app", "email"], metadata: { carId: String(f.auctionId), eventId: `fee-${f.id}`, link: "/dealer/auction-money" } }).catch(() => {});
    return f;
  } catch (err) {
    logWarn("Success fee notification failed", { error: err?.message, outcomeId: outcome?.id });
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
  const rows = await db.updateMany("auction_platform_fees", { id: feeId, status: "accrued" }, { status, note: note ? String(note).slice(0, 300) : null, settled_at: new Date().toISOString() });
  if (!rows.length) throw Object.assign(new Error("Fee state changed; refresh the ledger."), { status: 409 });
  return publicFee(rows[0]);
}

/** When a sale collapses (winner defaults) the fee is voided automatically; harmless when none exists. */
export async function voidFeeForOutcome(outcomeId, reason = "sale_not_completed") {
  try {
    const row = await findOne("auction_platform_fees", { outcome_id: outcomeId });
    if (row && row.status === "accrued") await db.updateMany("auction_platform_fees", { id: row.id, status: "accrued" }, { status: "void", note: reason, settled_at: new Date().toISOString() });
  } catch (err) { logWarn("Success fee void failed", { error: err?.message, outcomeId }); }
}
